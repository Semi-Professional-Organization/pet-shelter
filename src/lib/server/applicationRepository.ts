import initialApplicationsData from "@/data/applications.json";
import { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";
import { DomainValidationError, validateApplicationTransition } from "@/lib/domain/stateMachine";
import { recordAuditLog } from "@/lib/domain/auditLog";
import { SessionUser } from "@/lib/security/session";
import { prisma } from "@/lib/server/prisma";
import {
  handlePersistenceError,
  handleReadFailure,
  isDatabasePersistent,
  isRecordNotFound,
  type OnOutage,
} from "@/lib/persistenceMode";
import type { ApplicationChangeRefusal, SeenApplication } from "@/lib/validations/application";
import { findServerPetById, markCachedPetAdopted } from "./petRepository";
import { normalizeEmail } from "@/lib/notificationTokens";
import { registerStateReset } from "@/lib/stateResets";

/**
 * Internal signal distinguishing "the application is gone, or the caller lost a race" from "the
 * database is unreachable". The former is a user-facing answer, as is the `DomainValidationError`
 * of an illegal transition; the latter routes through handlePersistenceError.
 */
class TransitionError extends Error {
  constructor(
    message: string,
    readonly detail: Pick<ApplicationChangeRefusal, "gone" | "stored"> = {}
  ) {
    super(message);
  }
}

const applicationGone = () => new TransitionError("Application not found", { gone: true });

function toSeen({ status, adminReviewNotes }: { status: string; adminReviewNotes?: string | null }): SeenApplication {
  return { status: status as ApplicationStatus, adminReviewNotes: adminReviewNotes ?? "" };
}

/** Refuses a change made from an older view. No reload is asked for: it would lose what was typed. */
const applicationMoved = (stored: Parameters<typeof toSeen>[0]) =>
  new TransitionError(
    "Someone else changed this application while you had it open, so nothing was saved. What you typed is still here. Check what is stored now before you try again.",
    { stored: toSeen(stored) }
  );

const alreadyAdopted = (petName: string, applicantName: string) =>
  new TransitionError(
    `${petName} already has an approved application, from ${applicantName}, so this one was not approved. If ${petName} has come back to the shelter, set the animal to Available first.`
  );

/**
 * What staff are told when a status save failed for any reason not written for them. The error's
 * own text is never shown: Prisma's can quote the query, review notes included. A connection lost
 * after Postgres committed also lands here, so this cannot claim nothing was saved. Another tab,
 * not a reload: a reload loses what was typed in the dialog and which decision emails are still owed.
 *
 * It also says what a reviewer who finds the change saved cannot see: nothing that follows a save
 * was done, and what saving again does and does not make up for (#401). A second save writes the
 * decision's own audit entry; an approval's other entries and its emails belong to the first. Scheduling a meet and greet follows
 * the same save with other steps, so its action answers `unconfirmed` in its own words.
 */
export const APPLICATION_CHANGE_UNCONFIRMED_MESSAGE =
  "We could not confirm that this change was saved. Before trying again, open the application in another tab and check its status and review notes. If the change is there, nothing that follows a save was done: the audit log has no entry for it, and no email went to the applicant or to any applicant an approval closed. Saving the same decision again adds the decision to the audit log, though not an animal it marked adopted or the applications it closed. An unchanged decision is normally not emailed, so write a message to the applicant to send them one.";

/** A delete that failed may have happened too, but nothing follows one except its audit entry. */
const APPLICATION_DELETE_UNCONFIRMED_MESSAGE =
  "We could not confirm that this application was deleted. Before trying again, open the board in another tab and check whether it is still there. If it is gone, the audit log has no entry for the deletion.";

const HOME_VISIT_UNCONFIRMED_MESSAGE =
  "We could not confirm that this visit was recorded. Before trying again, open the application in another tab and check its Home Visit tab. If the visit is there, the audit log has no entry for it: recording the same visit again adds one.";

/**
 * A configured database refused or could not take a new application. Thrown
 * instead of mirroring the record, because the applicant would otherwise be
 * given a reference code for a row that no database holds.
 */
export class ApplicationWriteError extends Error {
  readonly cause?: unknown;
  constructor(cause?: unknown) {
    super("Could not save the adoption application");
    this.name = "ApplicationWriteError";
    this.cause = cause;
  }
}

/**
 * Adoption-application reads and writes over the repository layer.
 *
 * Ordering invariant (mirrors ./petRepository): **database first, mirror
 * second.** The in-memory store is a fallback read source only; it is written
 * after the database confirms, and reads never overwrite it wholesale — a read
 * that did would race concurrent inserts and silently drop just-submitted
 * applications.
 */

interface DbApplicationRecord {
  id: string;
  referenceCode: string | null;
  petId: string | null;
  petName: string;
  petBreed: string | null;
  applicantName: string;
  email: string;
  phone: string;
  address: string;
  identification: string | null;
  housingType: string;
  hasFencedYard: string;
  landlordApproval: string | null;
  currentPets: string;
  currentPetDetails: string | null;
  householdExperience: string;
  vetClinic: string | null;
  dailyAloneHours: string | null;
  applicantNotes: string | null;
  status: string;
  adminReviewNotes: string | null;
  interviewAt: Date | string | null;
  interviewLocation: string | null;
  interviewMeetingType: string | null;
  homeVisitAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

/** Milestone timestamps keep full precision; only createdAt/updatedAt are days. */
function toIsoStringOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

// Deep-cloned for the same reason as the pet cache — see `./petRepository`.
function freshApplications(): AdoptionApplicationRecord[] {
  return structuredClone(initialApplicationsData) as AdoptionApplicationRecord[];
}

let serverApplications: AdoptionApplicationRecord[] = freshApplications();

/** Test-only. Registered below for the test harness. */
export function resetApplications(): void {
  serverApplications = freshApplications();
}

registerStateReset("applications", resetApplications);

export function getServerApplications(): AdoptionApplicationRecord[] {
  return serverApplications;
}

/**
 * A `Date | string` column reduced to a `YYYY-MM-DD` domain string.
 *
 * `toString().split("T")[0]` is locale-fragile for real `Date` objects (whose
 * `toString()` is "Mon Jan 05 ..."), so this always goes through the ISO form.
 */
function toDayString(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function mapDbApplicationToRecord(a: DbApplicationRecord): AdoptionApplicationRecord {
  return {
    id: a.id,
    referenceCode: a.referenceCode || undefined,
    petId: a.petId || "",
    petName: a.petName,
    petBreed: a.petBreed || undefined,
    applicantName: a.applicantName,
    email: a.email,
    phone: a.phone,
    address: a.address,
    identification: a.identification || undefined,
    housingType: a.housingType,
    hasFencedYard: a.hasFencedYard,
    landlordApproval: a.landlordApproval || undefined,
    currentPets: a.currentPets,
    currentPetDetails: a.currentPetDetails || undefined,
    householdExperience: a.householdExperience,
    vetClinic: a.vetClinic || undefined,
    dailyAloneHours: a.dailyAloneHours || undefined,
    applicantNotes: a.applicantNotes || undefined,
    status: a.status as ApplicationStatus,
    adminReviewNotes: a.adminReviewNotes || undefined,
    interviewAt: toIsoStringOrNull(a.interviewAt),
    interviewLocation: a.interviewLocation || null,
    interviewMeetingType: a.interviewMeetingType || null,
    homeVisitAt: toIsoStringOrNull(a.homeVisitAt),
    createdAt: toDayString(a.createdAt),
    updatedAt: toDayString(a.updatedAt),
  };
}

/**
 * Lists every application, newest first.
 *
 * **An empty table is an answer, not an outage.** A shelter with no applications
 * yet, or one that has deleted them all, gets `[]`; the `applications.json`
 * fixtures are reached only when the query throws or no database is configured.
 * Serving them after an empty read would put demo applicants on the staff
 * board. Pinned by `tests/integration/emptyReadersAreAnswers.test.ts` (#65).
 *
 * For the same reason the boards pass `"refuse"`, so a thrown query is not answered with the
 * fixtures either (#271).
 */
export async function getServerApplicationsAsync({
  onOutage = "mirror",
}: { onOutage?: OnOutage } = {}): Promise<AdoptionApplicationRecord[]> {
  if (isDatabasePersistent()) {
    try {
      const dbApps = await prisma.adoptionApplication.findMany({
        orderBy: { createdAt: "desc" },
      });
      return dbApps.map((a) => mapDbApplicationToRecord(a as unknown as DbApplicationRecord));
    } catch (err) {
      handleReadFailure("Prisma applications query", err, onOutage);
      return serverApplications;
    }
  }
  return serverApplications;
}

export function findServerApplicationById(id: string): AdoptionApplicationRecord | null {
  const norm = id.trim().toLowerCase();
  return serverApplications.find((a) => a.id.toLowerCase() === norm) || null;
}

/**
 * Reads one application from the database. Pure read: a successful fetch is
 * *returned*, never pushed into the mirror — cache coherence must not be a
 * side effect of a find.
 *
 * **An empty read is an answer**, as it is for `getServerApplicationsAsync`: the mirror is
 * reached only from the `catch` or with no database configured. Falling through after a
 * successful miss served the `applications.json` demo records on a healthy database (#206).
 */
export async function findServerApplicationByIdAsync(id: string): Promise<AdoptionApplicationRecord | null> {
  if (isDatabasePersistent()) {
    try {
      const dbApp = await prisma.adoptionApplication.findUnique({ where: { id } });
      return dbApp ? mapDbApplicationToRecord(dbApp as unknown as DbApplicationRecord) : null;
    } catch (err) {
      handlePersistenceError("Prisma find application by id", err, "read");
      return findServerApplicationById(id); // DB unreachable: fall back to the mirror.
    }
  }
  return findServerApplicationById(id);
}

/**
 * Mirror lookup accepting either the public reference code or the raw id.
 * The reference code is tried first: it is the value an applicant is given and
 * the only one they are asked to quote, so it must not be shadowed by an id
 * that happens to collide with it.
 */
export function findServerApplicationByReference(reference: string): AdoptionApplicationRecord | null {
  const norm = reference.trim().toLowerCase();
  return (
    serverApplications.find((a) => (a.referenceCode || "").toLowerCase() === norm) ||
    serverApplications.find((a) => a.id.toLowerCase() === norm) ||
    null
  );
}

/**
 * Public tracking lookup. Accepts the reference code an applicant was issued,
 * and still accepts a bare application id so that every application submitted
 * before reference codes existed remains trackable.
 *
 * This resolves the applicant's *claim* only. It performs no authorization —
 * the caller must still match the record's email before returning anything, as
 * `lookupApplicationStatusAction` does.
 *
 * The two columns are matched in their own case, because Postgres compares them exactly: a
 * reference code as given (the caller passes it through `normalizeReferenceCode`, which
 * upper-cases it), an id lower-cased. Matching the id with the upper-cased input missed every
 * application whenever a database answered, including every emailed tracking link, which
 * `getTrackingUrl` builds from the id (#300).
 *
 * ceiling: the id leg assumes ids are lower case, which holds for every id this codebase has
 * minted (`app-<uuid>`, `app-<timestamp>`, the `app-NNN` fixtures). An id written with a capital
 * letter by some other route would not be found by it; `mode: "insensitive"` would find it, at
 * the cost of an index-less scan on an anonymous endpoint.
 *
 * An empty read is an answer, as in `findServerApplicationByIdAsync` (#206).
 */
export async function findServerApplicationByReferenceAsync(
  reference: string
): Promise<AdoptionApplicationRecord | null> {
  const trimmed = reference.trim();

  if (isDatabasePersistent()) {
    try {
      const dbApp = await prisma.adoptionApplication.findFirst({
        where: { OR: [{ referenceCode: trimmed }, { id: trimmed.toLowerCase() }] },
      });
      return dbApp ? mapDbApplicationToRecord(dbApp as unknown as DbApplicationRecord) : null;
    } catch (err) {
      handlePersistenceError("Prisma find application by reference", err, "read");
      return findServerApplicationByReference(trimmed); // DB unreachable: fall back to the mirror.
    }
  }
  return findServerApplicationByReference(trimmed);
}

/**
 * Saves a new application: to the database when one is configured, then to the mirror.
 *
 * **A configured database that fails the insert fails the submission.** This used
 * to swallow the error outside strict mode and mirror the record anyway, so the
 * applicant was told `success: true` and given a reference code for a row that
 * existed only in this process's memory and was gone at the next restart. That
 * was #97: an outage, or a foreign-key miss (P2003) on a `petId` the `Pet` table
 * does not hold, both ended there. An application is a record someone is told
 * we have, so this throws {@link ApplicationWriteError} instead and the caller
 * asks them to try again. Unique violations and strict mode still rethrow the
 * raw error through `handlePersistenceError`, as before.
 *
 * P2003 is not retried with `petId: null` the way `recordSponsorshipPledge`
 * does. The caller has just read the animal from the database, so the miss
 * needs a hard delete inside that window; refusing it is clearer than an
 * application quietly detached from its animal.
 *
 * With no database configured the mirror is the whole store, as it was.
 */
export async function insertServerApplication(newApp: AdoptionApplicationRecord): Promise<void> {
  if (isDatabasePersistent()) {
    try {
      await prisma.adoptionApplication.create({
        data: {
          id: newApp.id,
          referenceCode: newApp.referenceCode || null,
          petId: newApp.petId,
          petName: newApp.petName,
          petBreed: newApp.petBreed || null,
          applicantName: newApp.applicantName,
          email: newApp.email,
          phone: newApp.phone,
          address: newApp.address,
          identification: newApp.identification || null,
          housingType: newApp.housingType,
          hasFencedYard: newApp.hasFencedYard,
          landlordApproval: newApp.landlordApproval || null,
          currentPets: newApp.currentPets,
          currentPetDetails: newApp.currentPetDetails || null,
          householdExperience: newApp.householdExperience,
          vetClinic: newApp.vetClinic || null,
          dailyAloneHours: newApp.dailyAloneHours || null,
          applicantNotes: newApp.applicantNotes || null,
          status: newApp.status,
          adminReviewNotes: newApp.adminReviewNotes || null,
        },
      });
    } catch (err) {
      // Unique violations and strict mode rethrow here — a duplicate submission must reach the
      // caller, not the mirror. Everything else is a lost application if it is swallowed.
      handlePersistenceError("Prisma application creation (refused, not mirrored)", err, "write");
      throw new ApplicationWriteError(err);
    }
  }

  serverApplications = [newApp, ...serverApplications.filter((a) => a.id !== newApp.id)];

  recordAuditLog({
    actorId: "public_user",
    actorEmail: newApp.email,
    actorRole: "PUBLIC",
    action: "APPLICATION_SUBMITTED",
    entity: "AdoptionApplication",
    entityId: newApp.id,
    details: { petId: newApp.petId, petName: newApp.petName, applicantName: newApp.applicantName },
  });
}

/**
 * Records when a pre-adoption home visit took place.
 *
 * Separate from the status write on purpose: a milestone is not a status transition, so it is not
 * run through the FSM and cannot be refused by the transition graph.
 *
 * The write itself says whether there is such an application. A read before it could fail and answer
 * from this instance's mirror, which lacks most rows, so a live application was reported deleted.
 */
export async function recordHomeVisitMilestone(
  applicationId: string,
  homeVisitAt: string
): Promise<
  | { success: true; application: { petId: string | null; petName: string; applicantName: string } }
  | RefusedChange
> {
  const gone = { success: false, error: "Application not found", gone: true } as const;
  let application;

  if (isDatabasePersistent()) {
    try {
      application = await prisma.adoptionApplication.update({
        where: { id: applicationId },
        data: { homeVisitAt: new Date(homeVisitAt) },
      });
    } catch (err) {
      if (isRecordNotFound(err)) return gone;
      handlePersistenceError("Prisma application milestone update", err, "write");
      return { success: false, error: HOME_VISIT_UNCONFIRMED_MESSAGE, unconfirmed: true };
    }
  } else {
    application = serverApplications.find((a) => a.id === applicationId);
    if (!application) return gone;
  }

  serverApplications = serverApplications.map((a) => (a.id === applicationId ? { ...a, homeVisitAt } : a));

  return { success: true, application };
}

/**
 * What a status write does to the review notes: `undefined` keeps them, a string replaces them,
 * and `{ append }` adds an entry after what is already there. Scheduling a meet and greet appends:
 * it used to replace whatever reviewers had written (#169).
 */
export type ReviewNotesChange = string | { append: string } | undefined;

function applyReviewNotesChange(current: string | null | undefined, change: ReviewNotesChange): string | null {
  if (change === undefined) return current ?? null;
  if (typeof change === "string") return change;
  const kept = current?.trimEnd();
  return kept ? `${kept}\n\n${change.append}` : change.append;
}

function autoRejectionNote(petName: string, day: string): string {
  return `Automatically closed: ${petName} was adopted by an approved applicant on ${day}.`;
}

/**
 * An approval writes once per distinct review-note text among the applications it closes, so an
 * animal with many noted applications needs more than Prisma's default of 5 seconds. It may also
 * wait here for another approval of the same animal.
 *
 * ceiling: one round trip per distinct text. Append in a single SQL UPDATE if 15 seconds is ever
 * too short.
 */
const STATUS_TRANSACTION = { timeout: 15_000 } as const;

/** What an email to an applicant needs, and nothing reviewers wrote. */
export type ApplicantContact = Pick<
  AdoptionApplicationRecord,
  "id" | "petName" | "applicantName" | "email" | "phone"
>;

function toContact({ id, petName, applicantName, email, phone }: ApplicantContact): ApplicantContact {
  return { id, petName, applicantName, email, phone };
}

/**
 * Who an application is from, for telling when one person applied twice. Nothing stops that.
 *
 * ceiling: an address and a name, ignoring case and spacing. Two spellings of one name count as two
 * people, so the approved applicant can get a rejection for an application under another spelling.
 * The alternative, the address alone, would leave a housemate untold. Pinned by the tests, not
 * measured on real applications.
 */
export function applicantKey({ email, applicantName }: Pick<ApplicantContact, "email" | "applicantName">): string {
  return JSON.stringify([normalizeEmail(email), applicantName.trim().replace(/\s+/g, " ").toLowerCase()]);
}

/** A meet and greet as the interview columns hold it. */
export interface MeetingColumns {
  interviewAt: string;
  interviewLocation: string;
  interviewMeetingType: string;
}

/** What the reviewer saw. Scheduling gives no notes: it adds to them, so it cannot lose any. */
type Seen = Pick<SeenApplication, "status"> & Partial<SeenApplication>;

interface ApplicationChange {
  seen?: Seen;
  /** Worked out from the status the store holds, never from one read earlier. */
  nextStatus: (stored: ApplicationStatus) => ApplicationStatus;
  notes: ReviewNotesChange;
  meeting?: MeetingColumns;
}

/** One change as the store took it. */
interface AppliedChange {
  before: AdoptionApplicationRecord;
  after: AdoptionApplicationRecord;
  /** The animal this change moved to Adopted, not one that already was. */
  adoptedPetId: string | null;
  /** The animal's other open applications, closed by this approval, with the notes they now hold. */
  closed: Array<ApplicantContact & { adminReviewNotes: string | null }>;
}

type RefusedChange = ApplicationChangeRefusal & {
  /** The one failure that may have been saved, such as a connection lost after the commit. */
  unconfirmed?: true;
};

/**
 * Refuses a stored value that is neither what the reviewer saw nor what this change, worked out from
 * what they saw, would store. The second is a retry after the first try's answer was lost.
 */
function assertAsSeen(before: AdoptionApplicationRecord, { seen, nextStatus, notes }: ApplicationChange): void {
  if (!seen) return;
  const stored = toSeen(before);
  const statusKnown = stored.status === seen.status || stored.status === nextStatus(seen.status);
  const notesKnown =
    seen.adminReviewNotes === undefined ||
    stored.adminReviewNotes === seen.adminReviewNotes ||
    stored.adminReviewNotes === applyReviewNotesChange(seen.adminReviewNotes, notes);
  if (!statusKnown || !notesKnown) throw applicationMoved(before);
}

function applyChange(
  before: AdoptionApplicationRecord,
  change: ApplicationChange,
  today: string
): AdoptionApplicationRecord {
  assertAsSeen(before, change);
  const { nextStatus, notes, meeting } = change;
  const status = nextStatus(before.status);
  validateApplicationTransition(before.status, status);
  return {
    ...before,
    ...meeting,
    status,
    adminReviewNotes: applyReviewNotesChange(before.adminReviewNotes, notes) ?? undefined,
    updatedAt: today,
  };
}

/**
 * The animal an approval adopts and whose other applications it closes, or null. Those belong to
 * the transition alone: run on any write naming APPROVED, new notes on an old approval adopted an
 * animal returned since and rejected whoever had applied for it in the meantime.
 */
function petToAdopt(before: AdoptionApplicationRecord, after: AdoptionApplicationRecord): string | null {
  const becomesApproved = after.status === "APPROVED" && before.status !== "APPROVED";
  return (becomesApproved && before.petId) || null;
}

function changeInDatabase(id: string, change: ApplicationChange, today: string): Promise<AppliedChange> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.adoptionApplication.findUnique({ where: { id } });
    if (!row) throw applicationGone();

    // Mapped before anything is written, so a row the mapper cannot read refuses the save.
    const before = {
      ...mapDbApplicationToRecord(row as unknown as DbApplicationRecord),
      adminReviewNotes: row.adminReviewNotes ?? undefined,
    };
    const after = applyChange(before, change, today);
    const petId = petToAdopt(before, after);

    // Approvals for one animal queue here, before either holds an application the other must close.
    if (petId) {
      await tx.$queryRaw`SELECT id FROM "pets" WHERE id = ${petId} FOR NO KEY UPDATE`;
      // After the lock, so an approval that was ahead in that queue is seen. Only while the animal is
      // Adopted: one that came back is Available again, and its old approval must not stop the next.
      const holder = await tx.adoptionApplication.findFirst({
        where: { petId, id: { not: id }, status: "APPROVED", pet: { status: "Adopted" } },
        select: { applicantName: true },
      });
      if (holder) throw alreadyAdopted(before.petName, holder.applicantName);
    }

    const updated = await tx.adoptionApplication.updateMany({
      where: { id, status: before.status, adminReviewNotes: row.adminReviewNotes },
      data: {
        ...(change.meeting && { ...change.meeting, interviewAt: new Date(change.meeting.interviewAt) }),
        status: after.status,
        adminReviewNotes: after.adminReviewNotes ?? null,
        updatedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      const now = await tx.adoptionApplication.findUnique({ where: { id } });
      throw now ? applicationMoved(now) : applicationGone();
    }
    if (!petId) return { before, after, adoptedPetId: null, closed: [] };

    // `not: "Adopted"` so the count means a transition: re-approving after a step back to
    // review matches an animal already adopted, and must not audit Adopted -> Adopted.
    const adopted = await tx.pet.updateMany({
      where: { id: petId, status: { not: "Adopted" } },
      data: { status: "Adopted" },
    });

    const rejected = await tx.adoptionApplication.updateManyAndReturn({
      where: { petId, id: { not: id }, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      data: { status: "REJECTED" },
      select: {
        id: true,
        petName: true,
        applicantName: true,
        email: true,
        phone: true,
        adminReviewNotes: true,
      },
    });
    // Each row keeps its own notes, with the closing note after them (#360). The statement
    // above locked the rows and returned the notes they hold, so nothing can change them
    // before the writes below. One write per distinct text, not per row: most applications
    // have no notes yet.
    const append = autoRejectionNote(before.petName, today);
    const closed = rejected.map((other) => ({
      ...toContact(other),
      adminReviewNotes: applyReviewNotesChange(other.adminReviewNotes, { append }),
    }));
    for (const text of new Set(closed.map((other) => other.adminReviewNotes))) {
      await tx.adoptionApplication.updateMany({
        where: { id: { in: closed.filter((other) => other.adminReviewNotes === text).map((other) => other.id) } },
        data: { adminReviewNotes: text },
      });
    }
    return { before, after, adoptedPetId: adopted.count > 0 ? petId : null, closed };
  }, STATUS_TRANSACTION);
}

/** With no database the mirror is the store, and takes the change under the transaction's own rules. */
function changeInMirror(id: string, change: ApplicationChange, today: string): AppliedChange {
  const before = serverApplications.find((app) => app.id === id);
  if (!before) throw applicationGone();

  const after = applyChange(before, change, today);
  const petId = petToAdopt(before, after);
  if (!petId) return { before, after, adoptedPetId: null, closed: [] };

  const holder = serverApplications.find(
    (other) => other.id !== id && other.petId === petId && other.status === "APPROVED"
  );
  if (holder && findServerPetById(petId)?.status === "Adopted") {
    throw alreadyAdopted(before.petName, holder.applicantName);
  }

  const append = autoRejectionNote(before.petName, today);
  return {
    before,
    after,
    adoptedPetId: markCachedPetAdopted(petId, before.petName)?.id ?? null,
    closed: serverApplications
      .filter(
        (other) =>
          other.id !== id &&
          other.petId === petId &&
          (other.status === "SUBMITTED" || other.status === "UNDER_REVIEW")
      )
      .map((other) => ({
        ...toContact(other),
        adminReviewNotes: applyReviewNotesChange(other.adminReviewNotes, { append }),
      })),
  };
}

/**
 * Changes an application's status and notes, and its meeting when there is one, in one
 * transaction, then the mirror and the audit log.
 *
 * **Everything is taken from the row the transaction read**, never from an earlier read or this
 * instance's mirror, which another instance can have left behind: the status the change starts
 * from, the audit entries, who to write to, and what the mirror holds afterwards. The write is
 * conditional on the status and the notes still being the ones read, so of two writers one is
 * refused. What was read is compared with what the reviewer saw, when the caller says (#364).
 *
 * If the transaction fails nothing else is touched, neither the mirror nor the audit log.
 *
 * ceiling: a home visit recorded between the read and the write is missing from the mirror, which
 * is read only when the database cannot be. Take the row from the write's `RETURNING` if it ever
 * has another reader.
 */
async function changeApplication(
  id: string,
  change: ApplicationChange,
  actor: SessionUser,
  applicantMessage?: string
): Promise<({ success: true } & AppliedChange) | RefusedChange> {
  const persistent = isDatabasePersistent();
  const today = toDayString(new Date());

  let applied: AppliedChange;
  try {
    applied = persistent ? await changeInDatabase(id, change, today) : changeInMirror(id, change, today);
  } catch (err) {
    if (err instanceof TransitionError) return { success: false, error: err.message, ...err.detail };
    if (err instanceof DomainValidationError) return { success: false, error: err.message };
    handlePersistenceError("Prisma application status transaction", err, "write");
    return { success: false, error: APPLICATION_CHANGE_UNCONFIRMED_MESSAGE, unconfirmed: true };
  }
  const { before, after, adoptedPetId, closed } = applied;

  // By the id of the row that changed, so the lookup's name fallback cannot mark another animal.
  if (persistent && adoptedPetId) markCachedPetAdopted(adoptedPetId, after.petName);

  const closedNotes = new Map(closed.map((other) => [other.id, other.adminReviewNotes]));
  if (!serverApplications.some((app) => app.id === id)) serverApplications = [after, ...serverApplications];
  serverApplications = serverApplications.map((app) => {
    if (app.id === id) return after;
    if (!closedNotes.has(app.id)) return app;
    return {
      ...app,
      status: "REJECTED" as ApplicationStatus,
      adminReviewNotes: closedNotes.get(app.id) ?? undefined,
      updatedAt: today,
    };
  });

  const by = { actorId: actor.id, actorEmail: actor.email, actorRole: actor.role };
  if (adoptedPetId) {
    recordAuditLog({
      ...by,
      action: "PET_STATUS_TRANSITION_ADOPTED",
      entity: "Pet",
      entityId: adoptedPetId,
      details: { adoptionApplicationId: id, applicant: before.applicantName },
    });
  }
  for (const { id: closedId } of closed) {
    recordAuditLog({
      ...by,
      action: "APPLICATION_AUTO_REJECTED_DUE_TO_ADOPTION",
      entity: "AdoptionApplication",
      entityId: closedId,
      details: { approvedApplicationId: id, petId: before.petId },
    });
  }
  const { notes } = change;
  recordAuditLog({
    ...by,
    action: `APPLICATION_STATUS_${after.status}`,
    entity: "AdoptionApplication",
    entityId: id,
    // The note this write supplied: the whole text it set, or the entry it appended.
    details: {
      before: before.status,
      after: after.status,
      notes: typeof notes === "object" ? notes.append : notes,
      ...(applicantMessage ? { applicantMessage } : {}),
    },
  });

  return { success: true, ...applied };
}

/**
 * Saves a review decision, enforcing the transition graph.
 *
 * `applicantMessage` is what the decision email is about to tell the applicant. It is kept in the
 * audit entry only, never on the application, where a reader could hand it back to the public.
 *
 * `statusUnchanged` is set when the application already had `targetStatus`.
 *
 * `turnedDown` are the other applications this approval closed, so the caller can tell their
 * applicants (#387). Absent when there are none. Another application by the approved applicant,
 * whom a rejection would only contradict, has its id in `ownDuplicates` instead.
 *
 * `application` is who to write to about the decision (#380). It carries what an email needs and
 * none of the review notes.
 */
export async function atomicUpdateApplicationStatus(
  applicationId: string,
  targetStatus: ApplicationStatus,
  notes: ReviewNotesChange,
  actor: SessionUser,
  applicantMessage?: string,
  seen?: SeenApplication
): Promise<
  | {
      success: true;
      application: ApplicantContact;
      statusUnchanged?: true;
      turnedDown?: ApplicantContact[];
      ownDuplicates?: string[];
    }
  | RefusedChange
> {
  const change = await changeApplication(
    applicationId,
    { seen, nextStatus: () => targetStatus, notes },
    actor,
    applicantMessage
  );
  if (!change.success) return change;

  const { before, after } = change;
  const approvedKey = applicantKey(before);
  const closed = change.closed.map(toContact);
  const turnedDown = closed.filter((app) => applicantKey(app) !== approvedKey);
  const ownDuplicates = closed.filter((app) => applicantKey(app) === approvedKey).map((app) => app.id);
  return {
    success: true,
    application: toContact(after),
    statusUnchanged: before.status === after.status || undefined,
    turnedDown: turnedDown.length > 0 ? turnedDown : undefined,
    ownDuplicates: ownDuplicates.length > 0 ? ownDuplicates : undefined,
  };
}

/**
 * Books a meet and greet: `note` is appended to the review notes and the interview columns are set
 * by the same statement, so the notes and the tracking page cannot name different meetings.
 *
 * A submitted application moves to Under Review and any other status is kept, so this never
 * approves one.
 */
export async function scheduleApplicationMeeting(
  applicationId: string,
  meeting: MeetingColumns,
  note: string,
  actor: SessionUser,
  seen?: Pick<SeenApplication, "status">
): Promise<
  { success: true; application: ApplicantContact; status: ApplicationStatus; petId: string } | RefusedChange
> {
  const change = await changeApplication(
    applicationId,
    {
      seen,
      nextStatus: (stored) => (stored === "SUBMITTED" ? "UNDER_REVIEW" : stored),
      notes: { append: note },
      meeting,
    },
    actor
  );
  if (!change.success) return change;

  const { after } = change;
  return { success: true, application: toContact(after), status: after.status, petId: after.petId };
}

/**
 * Deletes an application. The database's own answer to the delete says whether there was one, and
 * names who it was from for the audit entry, never this instance's mirror.
 */
export async function deleteServerApplication(
  id: string,
  actor: SessionUser
): Promise<{ success: true } | RefusedChange> {
  let removed: Pick<AdoptionApplicationRecord, "applicantName" | "petName"> | undefined;

  if (isDatabasePersistent()) {
    try {
      removed = await prisma.adoptionApplication.delete({ where: { id } });
    } catch (err) {
      if (!isRecordNotFound(err)) {
        handlePersistenceError("Prisma application delete", err, "write");
        return { success: false, error: APPLICATION_DELETE_UNCONFIRMED_MESSAGE, unconfirmed: true };
      }
    }
  } else {
    removed = serverApplications.find((a) => a.id === id);
  }

  serverApplications = serverApplications.filter((a) => a.id !== id);
  if (!removed) return { success: false, error: "Application not found", gone: true };

  recordAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "APPLICATION_DELETED",
    entity: "AdoptionApplication",
    entityId: id,
    details: { applicantName: removed.applicantName, petName: removed.petName },
  });

  return { success: true };
}