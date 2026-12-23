"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import {
  applicationFormSchema,
  ApplicationFormInput,
  updateApplicationStatusSchema,
  UpdateApplicationStatusInput,
  UpdateApplicationStatusResult,
  scheduleInterviewSchema,
  ScheduleInterviewInput,
  recordHomeVisitSchema,
  RecordHomeVisitInput,
} from "@/lib/validations/application";
import {
  trackApplicationLookupSchema,
  TrackApplicationLookupInput,
  PublicApplicationTrackingDTO,
  PublicInterviewDetails,
} from "@/lib/validations/applicationTracking";
import { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";
import { getVerifiedSession } from "@/lib/security/dal";
import { assertHasPermission, isAuthorizationError, PERMISSIONS } from "@/lib/security/rbac";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { withIdempotency } from "@/lib/security/idempotency";
import {
  getServerApplicationsAsync,
  APPLICATION_CHANGE_UNCONFIRMED_MESSAGE,
  ApplicationWriteError,
  ClosedApplication,
  applicantKey,
  insertServerApplication,
  atomicUpdateApplicationStatus,
  deleteServerApplication,
  findServerApplicationByIdAsync,
  findServerApplicationByReferenceAsync,
  recordApplicationMilestones,
} from "@/lib/server/applicationRepository";
import {
  generateReferenceCode,
  normalizeReferenceCode,
  deriveApplicationProgress,
  combineInterviewDateTime,
  splitInterviewDateTime,
} from "@/lib/domain/applicationWorkflow";
import {
  PetStoreUnavailableError,
  findPetForWriteAsync,
  findServerPetById,
} from "@/lib/server/petRepository";
import { getPetStatusPresentation, getPlacementOptions } from "@/lib/presentation/petStatusPresentation";
import {
  sendApplicationConfirmationEmail,
  sendStaffApplicationAlert,
  sendApplicationStatusUpdateEmail,
  sendInterviewInvitationEmail,
} from "@/lib/email";
import { recordAuditLog } from "@/lib/domain/auditLog";
import { uniqueViolationOn } from "@/lib/server/uniqueViolation";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";

export async function getApplications(): Promise<AdoptionApplicationRecord[]> {
  const session = await getVerifiedSession();
  assertHasPermission(session, PERMISSIONS.VIEW_APPLICATIONS);

  return getServerApplicationsAsync();
}

const MAX_REFERENCE_CODE_ATTEMPTS = 5;

/**
 * What an applicant is told when the animal could not be read. Nothing was written, so it
 * says so and asks for a retry.
 */
const APPLICATION_STORE_UNAVAILABLE_MESSAGE =
  "We could not submit your application because our adoption records are unavailable right now. Nothing was submitted; please try again in a few minutes.";

/**
 * What an applicant is told when the insert failed. A connection lost after Postgres committed
 * also lands here, so this cannot claim nothing was saved; it says what is known instead.
 */
const APPLICATION_WRITE_UNCONFIRMED_MESSAGE =
  "We could not confirm that your application was saved, so we cannot give you a reference code. Please try again in a few minutes.";

/**
 * True for a unique violation that names the `referenceCode` index.
 *
 * Until 2026-10-13 this read `err.meta.target`, which Prisma 7 with
 * `@prisma/adapter-pg` never sets — so it returned `false` for every collision and
 * `insertWithUniqueReferenceCode` never took its retry: a colliding reference code
 * surfaced as a failed submission. `uniqueViolationOn` reads the shape this client
 * really raises; see `src/lib/server/uniqueViolation.ts` for the captured error.
 *
 * Strictly `true`. An *unnamed* violation is not retried here, unlike the two
 * pledge ledgers: this insert writes a caller-supplied `id` as well, so the
 * reference code is not provably the only unique it could have violated.
 */
function isReferenceCodeCollision(err: unknown): boolean {
  return uniqueViolationOn(err, "referenceCode") === true;
}

/**
 * Inserts an application, allocating its public reference code.
 *
 * Uniqueness is enforced by the unique index, not by the generator: a losing
 * race surfaces as P2002 and is retried with a fresh code. Any other error
 * propagates untouched, so a genuine write failure is never mistaken for a
 * collision and silently retried.
 */
async function insertWithUniqueReferenceCode(
  draft: Omit<AdoptionApplicationRecord, "referenceCode">
): Promise<AdoptionApplicationRecord> {
  let lastCollision: unknown;
  for (let attempt = 0; attempt < MAX_REFERENCE_CODE_ATTEMPTS; attempt += 1) {
    const candidate: AdoptionApplicationRecord = {
      ...draft,
      referenceCode: generateReferenceCode(),
    };

    try {
      await insertServerApplication(candidate);
      return candidate;
    } catch (err) {
      if (!isReferenceCodeCollision(err)) throw err;
      lastCollision = err;
    }
  }

  // Logged here because `handlePersistenceError` rethrows a P2002 without logging it, and the
  // outer catch does not log an `ApplicationWriteError`. Wrapped, so the applicant gets the same
  // answer as any refused insert.
  console.error(
    `[submitApplication] No free reference code after ${MAX_REFERENCE_CODE_ATTEMPTS} attempts`,
    describeFailureForLog(lastCollision)
  );
  throw new ApplicationWriteError(lastCollision);
}

/**
 * What the submit, status and lookup paths write to the server log for an unexpected failure. An
 * error from Prisma is reduced by `describeFailureWithoutValues`, because its text can hold an
 * applicant's details; anything else is logged whole, since its message is this codebase's or
 * Node's own text.
 *
 * ceiling: "from Prisma" is recognised by a `Prisma*` or `DriverAdapterError` name, a `P####`
 * code, or a `meta.driverAdapterError`. A database error that reached here in some other shape
 * would be logged whole. Measured only against the shapes in
 * `tests/integration/adoptionSubmissionGuards.test.ts` and `src/lib/server/uniqueViolation.ts`.
 */
function describeFailureForLog(err: unknown): unknown {
  if (typeof err !== "object" || err === null) return err;
  const { name, code, meta } = err as {
    name?: unknown;
    code?: unknown;
    meta?: { driverAdapterError?: unknown };
  };
  const fromPrisma =
    (typeof name === "string" && (name.startsWith("Prisma") || name === "DriverAdapterError")) ||
    (typeof code === "string" && /^P\d{4}$/.test(code)) ||
    meta?.driverAdapterError !== undefined;
  return fromPrisma ? describeFailureWithoutValues(err) : err;
}

export async function submitApplication(
  data: ApplicationFormInput,
  idempotencyKey?: string
): Promise<{ success: boolean; data?: AdoptionApplicationRecord; error?: string }> {
  try {
    const validated = applicationFormSchema.parse(data);

    // 1. Rate limiting — two independent budgets, neither keyed on the other's input.
    // The address budget is the one that actually bounds an attacker; the email
    // budget bounds spam against one mailbox but is trivially bypassed by varying
    // the address. See tasks/decisions/2026-09-08-rate-limit-keys-carry-no-attacker-supplied-value.md.
    const addressLimit = await checkAddressRateLimit("submit-app", 20, 600000);
    if (addressLimit.limited) {
      return {
        success: false,
        error: `Submission rate limit exceeded. Please wait ${addressLimit.retryAfterSeconds}s before submitting again.`,
      };
    }
    const emailLimit = checkRateLimit(`submit-app:email:${validated.email.toLowerCase()}`, 10, 600000);
    if (!emailLimit.success) {
      return {
        success: false,
        error: `Submission rate limit exceeded. Please wait ${emailLimit.retryAfterSeconds}s before submitting again.`,
      };
    }

    // 2. The target animal: it must exist, not be archived, and be adoptable.
    //
    // The first two lines are the same checks as `getPetById`'s guard in `src/actions/pets.ts`,
    // whose comment explains them, but over a different reader: that page uses the display reader,
    // which may answer from the mirror during an outage, and this uses `findPetForWriteAsync`,
    // which may not. Sponsorship checkout is the third site carrying the exact-id and archive checks
    // (not the status check: whether an adopted animal may still be sponsored is the status-guards
    // work's call), so the extraction into the repository is now due —
    // `tasks/open/three-copies-of-the-pet-visibility-guard.md`.
    //
    // Placed after the rate limits on purpose. This is a database query on an unauthenticated
    // POST; the mirror read it replaces was free, so leaving it above the budgets would hand
    // an anonymous caller one `findUnique` per request with nothing bounding it.
    //
    // Read with `findPetForWriteAsync`, not the display reader: when the database is configured
    // and cannot answer, it throws rather than handing back the `src/data/pets.json` mirror, so an
    // outage refuses the application instead of accepting one against a demo animal
    // (`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`).
    //
    // The exact-id comparison is **not** redundant. Where the database answers, a case-variant is
    // simply not found. With no database configured the mirror is the store, and its lookup
    // lowercases while Postgres does not, so `PET-001` resolves to fixture `pet-001`. That is the
    // one route left to this comparison, and `tests/integration/adoptionSubmissionGuards.test.ts`
    // covers it there for exactly that reason.
    const requestedPetId = validated.petId.trim();
    let pet;
    try {
      pet = await findPetForWriteAsync(requestedPetId);
    } catch (err) {
      if (!(err instanceof PetStoreUnavailableError)) throw err;
      return { success: false, error: APPLICATION_STORE_UNAVAILABLE_MESSAGE };
    }
    if (!pet || pet.id !== requestedPetId) {
      // The comment above the old check said "verify target pet exists"; the code read
      // `pet && pet.isArchived`, which skipped the check entirely when nothing matched, so any
      // id the mirror did not hold — including one that exists nowhere — was accepted.
      return {
        success: false,
        error: "We could not find that animal. Please choose one from the adoption gallery and try again.",
      };
    }
    if (pet.isArchived) {
      return {
        success: false,
        error: "This animal is currently archived and is no longer accepting new adoption applications.",
      };
    }
    const placement = getPlacementOptions(pet);
    if (placement.foster) {
      // Its own words: the status label below would read "Available" (#425).
      return {
        success: false,
        error: `${pet.name} needs a foster home first, so we are not taking adoption applications for them right now. Please message us on WhatsApp to ask about fostering.`,
      };
    }
    if (!placement.adopt) {
      // `getPlacementOptions` rather than a status comparison here, so this agrees with the card,
      // the profile and the form by construction. Only an `Available` animal is open: `Pending`
      // is a stage of the adoption track whose button already renders disabled, and that is the
      // product call recorded in
      // `tasks/decisions/2026-09-10-pending-is-a-stage-of-adoption-not-a-track.md`.
      //
      // A stored status the mapper did not recognise reaches here unchanged, not as Available,
      // and is refused with the label "Status unknown".
      return {
        success: false,
        error: `${pet.name} is not currently accepting adoption applications (${getPetStatusPresentation(pet.status).labelFallback}).`,
      };
    }

    // 3. Idempotency Wrapper
    return await withIdempotency(idempotencyKey, async () => {
      const today = new Date().toISOString().split("T")[0];

      const draft: Omit<AdoptionApplicationRecord, "referenceCode"> = {
        // Random, not `app-${Date.now()}`: two submissions in the same millisecond shared that id,
        // the insert raised P2002 on `id`, and `insertWithUniqueReferenceCode` retries only a
        // `referenceCode` collision, so the second applicant was refused (#201).
        id: `app-${crypto.randomUUID()}`,
        // The verified row's own id and name, not the request's. Both matter, and neither is
        // cosmetic:
        //
        // `petId` — the guard above compares `validated.petId.trim()`, while this used to write
        // the untrimmed string. `applicationFormSchema` does not trim, so a posted `" pet-001 "`
        // passed every check and was then written with its whitespace into a column carrying a
        // foreign key to `Pet.id`. Prisma raises P2003, `insertServerApplication` hands it to
        // `handlePersistenceError(…, "write")`, and outside strict mode that swallows anything
        // but P2002 — so the row never reached the database, survived only in the in-memory
        // mirror until the next restart, and the applicant was still told `success: true` and
        // given a reference code. (A refused insert now fails the submission instead; see
        // `insertServerApplication`.)
        //
        // `petName` — it was taken from the request while the resolved animal sat in scope, and
        // two places downstream treated that name as identifying. `atomicUpdateApplicationStatus`
        // auto-rejected other open applications matching on `petName` as well as `petId` (until
        // #215; it matches a non-empty `petId` only now), and `markCachedPetAdopted` marks the first pet matching *either* id or name. A submission
        // naming a popular animal it was not for could therefore close that animal's real
        // applications on approval, and flip the wrong pet to Adopted when it sorted earlier in
        // the mirror.
        // `petBreed` for the same reason, and it was not being written at all. The column's own
        // comment in `prisma/schema.prisma` says "Snapshot of the pet's breed at application
        // time. Same rationale as petName" — it exists so the record survives `petId` going null
        // under `onDelete: SetNull`. Leaving it null meant the tracking portal's
        // `pet?.breed || app.petBreed` was carried entirely by re-reading the live animal, and
        // showed no breed at all once that animal was gone, which is the case the column is for.
        petId: pet.id,
        petName: pet.name,
        petBreed: pet.breed,
        applicantName: validated.applicantName,
        email: validated.email,
        phone: validated.phone,
        address: validated.address,
        identification: validated.identification,
        housingType: validated.housingType,
        hasFencedYard: validated.hasFencedYard,
        landlordApproval: validated.landlordApproval,
        currentPets: validated.currentPets,
        currentPetDetails: validated.currentPetDetails,
        householdExperience: validated.householdExperience,
        vetClinic: validated.vetClinic,
        dailyAloneHours: validated.dailyAloneHours,
        applicantNotes: validated.applicantNotes,
        status: "SUBMITTED",
        adminReviewNotes: "",
        createdAt: today,
        updatedAt: today,
      };

      // The reference code's suffix is random, so uniqueness is guaranteed by
      // the unique index rather than by generation. A collision is a retry, not
      // a failed application — see generateReferenceCode's ceiling note.
      const newApp = await insertWithUniqueReferenceCode(draft);
      try {
        revalidatePath("/admin/applications");
      } catch {
        // Safe outside Next.js runtime
      }

      // Not awaited: the application is saved, so a mail outage must not fail it. Scheduled apart,
      // so neither email waits for the other or is lost to its failure.
      scheduleAfterResponse(() => sendApplicationConfirmationEmail(newApp));
      scheduleAfterResponse(() => sendStaffApplicationAlert(newApp));

      return { success: true, data: newApp };
    });
  } catch (err: unknown) {
    // Thrown, not returned, from inside `withIdempotency`, so a retry with the same key runs again
    // instead of replaying this failure.
    // Already logged where it was thrown: by the repository for a refused insert, and by
    // `insertWithUniqueReferenceCode` for exhausted reference-code retries.
    if (err instanceof ApplicationWriteError) {
      return { success: false, error: APPLICATION_WRITE_UNCONFIRMED_MESSAGE };
    }
    // A ZodError's `.message` is `JSON.stringify(issues)`; its first issue is written for the
    // applicant. Same handling as `submitDonationPledgeAction`.
    if (err instanceof ZodError) {
      return {
        success: false,
        error: err.issues[0]?.message ?? "Please check the application details and try again.",
      };
    }
    // Never `err.message`: this is an anonymous caller, and a raw P2002 (which
    // `insertServerApplication` rethrows unwrapped) carried Prisma's own invocation text, model
    // and column names to the public (#201). Log the cause for staff; the applicant gets the same
    // message as a refused insert, which is true whatever failed here.
    console.error("[submitApplication] Unexpected failure", describeFailureForLog(err));
    return { success: false, error: APPLICATION_WRITE_UNCONFIRMED_MESSAGE };
  }
}

/**
 * Between the starts of two emails to closed applicants: four a second, well under the ten a
 * second Resend allows a team by default, past which it refuses the email.
 *
 * ceiling: about 200 applicants inside the 60 seconds `src/app/admin/applications/page.tsx` allows;
 * any past it are cut off. Use
 * Resend's batch endpoint if an animal ever draws that many.
 */
const CLOSED_EMAIL_INTERVAL_MS = 250;

/**
 * Emails the applicants an approval turned down. Each send starts on its own time and none waits
 * for the one before, so one that fails or never answers holds up nobody else's.
 *
 * One letter for each person, however many times they applied.
 */
async function emailClosedApplicants(closed: ClosedApplication[]): Promise<void> {
  const byPerson = new Map<string, ClosedApplication>();
  for (const app of closed) {
    const person = applicantKey(app);
    if (!byPerson.has(person)) byPerson.set(person, app);
  }
  await Promise.all(
    [...byPerson.values()].map(async (app, index) => {
      await new Promise((resolve) => setTimeout(resolve, (index + 1) * CLOSED_EMAIL_INTERVAL_MS));
      try {
        await sendApplicationStatusUpdateEmail(app, "REJECTED");
      } catch (err) {
        console.error("[updateApplicationStatus] Email to a closed applicant failed", app.id, err);
      }
    })
  );
}

/**
 * Saves a review decision. `nothingToEmail` says no email was due.
 *
 * An email is due when the box is ticked and there is something to tell the applicant: a changed
 * status, a message, or a decision the board marks as owed one. Without that rule an internal
 * note on an application approved last month sent "Application Approved!" again (#361).
 *
 * The email is written to the row the save itself read, so it goes out even when this action
 * could not read the application beforehand (#380). That case used to save, send nothing and
 * return a `warning`; nothing returns one now. `emailOwed` still marks the applicants an
 * approval closed without emailing them (#387).
 */
export async function updateApplicationStatus(
  input: UpdateApplicationStatusInput
): Promise<UpdateApplicationStatusResult> {
  try {
    const session = await getVerifiedSession();
    assertHasPermission(session, PERMISSIONS.REVIEW_APPLICATIONS);

    const validated = updateApplicationStatusSchema.parse(input);
    const notifyApplicant = validated.notifyApplicant !== false;
    const applicantMessage = validated.applicantMessage || undefined;

    const result = await atomicUpdateApplicationStatus(
      validated.id,
      validated.status,
      validated.adminReviewNotes,
      session,
      notifyApplicant ? applicantMessage : undefined
    );

    if (!result.success) {
      return { success: false, error: result.error };
    }

    const emailDue =
      notifyApplicant && (!result.statusUnchanged || !!applicantMessage || !!validated.emailOwed);

    // Non-blocking transactional email notification for status change. The applicant reads only
    // the message written for them, never the review notes saved above: those are the
    // reviewers' own (owner's decision on PR #334, 2026-12-18). The audit entry written above keeps
    // a copy of the message, since a failed send is not reported here.
    const recipient = result.application;
    if (recipient && emailDue) {
      scheduleAfterResponse(() =>
        sendApplicationStatusUpdateEmail(recipient, validated.status, applicantMessage)
      );
    }

    // The applicants this approval turned down get the ordinary rejection, under the same box, and
    // never the message above, which was written to somebody else (#387).
    const turnedDown = result.turnedDown ?? [];
    if (notifyApplicant && turnedDown.length > 0) {
      scheduleAfterResponse(() => emailClosedApplicants(turnedDown));
    }

    try {
      revalidatePath("/admin/applications");
      revalidatePath("/admin/pets");
      revalidatePath("/pets");
      revalidatePath("/");
    } catch {
      // Safe outside Next.js runtime
    }

    const answer: UpdateApplicationStatusResult = { success: true };
    if (turnedDown.length > 0 || result.ownDuplicates) {
      answer.closed = {
        applicants: turnedDown.map(({ id, applicantName }) => ({ id, applicantName })),
        emailed: notifyApplicant,
        ...(result.ownDuplicates ? { ownDuplicates: result.ownDuplicates } : {}),
      };
    }
    if (notifyApplicant && !emailDue) answer.nothingToEmail = true;
    return answer;
  } catch (err: unknown) {
    if (isAuthorizationError(err)) return { success: false, error: err.message };
    // A ZodError's `.message` is its serialised issues.
    if (err instanceof ZodError) {
      return { success: false, error: err.issues[0]?.message ?? "Please check the decision and try again." };
    }
    // Refused transitions were returned above. What is left was not written for staff, and is logged
    // here because `handlePersistenceError` rethrows without logging.
    console.error("[updateApplicationStatus] Unexpected failure", describeFailureForLog(err));
    return { success: false, error: APPLICATION_CHANGE_UNCONFIRMED_MESSAGE };
  }
}

/**
 * How a scheduled meet and greet is written into the review notes. The tracking lookup reads
 * the latest one back for interviews that predate the milestone columns
 * (`readInterviewDetails`); it hands the applicant nothing else from the notes.
 */
const MEET_AND_GREET_NOTE_MARKER = "[Meet & Greet Scheduled:";

/**
 * What a reviewer is told when the save behind a meet and greet could not be confirmed (#401).
 * The note may be saved, so the meeting looks booked, and none of the steps after it ran. The
 * tracking page reads the latest note when an application has no interview date, so only a
 * meeting moved from one that set the date shows wrongly there.
 */
const MEET_AND_GREET_UNCONFIRMED_MESSAGE =
  "We could not confirm that this meet and greet was saved. Before trying again, open the application in another tab and check its review notes. If the meeting is there, nothing that follows a save was done: no invitation was sent, the audit log has no entry for it, and the applicant's tracking page may still show an earlier meeting for this application. Scheduling it again does those steps and adds a second note for the same meeting.";

/**
 * Schedules a meet and greet. Answers with the status it wrote; the board shows the rest from
 * the server's list, which `revalidatePath` refreshes. The review dialog used to follow a
 * schedule with a status save, which replaced these notes, sent a second email and reopened
 * an application already decided.
 *
 * The meeting is appended to the review notes, after whatever reviewers had written there,
 * which it used to replace (#169).
 */
export async function scheduleApplicationInterview(
  input: ScheduleInterviewInput
): Promise<{ success: true; status: ApplicationStatus } | { success: false; error: string }> {
  try {
    const session = await getVerifiedSession();
    assertHasPermission(session, PERMISSIONS.REVIEW_APPLICATIONS);

    const validated = scheduleInterviewSchema.parse(input);
    const app = await findServerApplicationByIdAsync(validated.applicationId);

    if (!app) {
      return { success: false, error: "Application not found" };
    }

    const meetingTypeLabel = validated.meetingType === "video_call" ? "Virtual Video Call" : "In-Person Visit";
    const formattedNotes = `${MEET_AND_GREET_NOTE_MARKER} ${validated.interviewDate} at ${validated.interviewTime} (${meetingTypeLabel}) - Location: ${validated.location}] ${validated.coordinatorNotes || ""}`.trim();

    // A submitted application moves to Under Review; any other status is kept. Either way
    // the meeting's details are appended to the review notes, inside the transaction, after
    // what the database holds. A write the repository refused stops here, before the
    // milestones, the audit entry and the invitation claim it happened.
    const status: ApplicationStatus = app.status === "SUBMITTED" ? "UNDER_REVIEW" : app.status;
    const written = await atomicUpdateApplicationStatus(app.id, status, { append: formattedNotes }, session);
    if (!written.success) {
      return {
        success: false,
        error: written.unconfirmed
          ? MEET_AND_GREET_UNCONFIRMED_MESSAGE
          : written.error || "Failed to schedule interview",
      };
    }

    // Record the interview as structured data. The formatted note above stays
    // for staff readability, but the public tracking portal now reads these
    // columns instead of parsing that text back out of the notes field.
    //
    // Only written when the date and time actually parse. Passing the null
    // through would clear whatever interview was already on the record, so an
    // unparseable time would silently un-schedule a real appointment; leaving
    // the columns alone instead means the note above still carries it, and the
    // legacy reader in `readInterviewDetails` still lights the step.
    const interviewAt = combineInterviewDateTime(validated.interviewDate, validated.interviewTime);
    if (interviewAt) {
      await recordApplicationMilestones(app.id, {
        interviewAt,
        interviewLocation: validated.location,
        interviewMeetingType: validated.meetingType,
      });
    }

    // Record interview scheduled audit log
    recordAuditLog({
      actorId: session.id,
      actorEmail: session.email,
      actorRole: session.role,
      action: "INTERVIEW_SCHEDULED",
      entity: "AdoptionApplication",
      entityId: app.id,
      details: {
        petId: app.petId,
        petName: app.petName,
        applicantName: app.applicantName,
        interviewDate: validated.interviewDate,
        interviewTime: validated.interviewTime,
        meetingType: validated.meetingType,
        location: validated.location,
      },
    });

    // Dispatch interview invitation email to applicant
    if (validated.notifyApplicant !== false) {
      scheduleAfterResponse(() =>
        sendInterviewInvitationEmail(app, {
          interviewDate: validated.interviewDate,
          interviewTime: validated.interviewTime,
          location: validated.location,
          meetingType: validated.meetingType,
          coordinatorNotes: validated.coordinatorNotes,
          coordinatorName: session.email.split("@")[0],
        })
      );
    }

    try {
      revalidatePath("/admin/applications");
    } catch {
      // Safe outside Next.js runtime
    }

    return { success: true, status };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to schedule interview";
    return { success: false, error: msg };
  }
}

/**
 * Records that a pre-adoption home visit took place.
 *
 * Deliberately not a status transition: the application stays UNDER_REVIEW
 * while the home visit happens, and this only lights the corresponding step in
 * the applicant's tracking portal. See
 * `tasks/decisions/2026-09-08-interview-and-home-visit-are-milestones-not-statuses.md`.
 */
export async function recordApplicationHomeVisit(
  input: RecordHomeVisitInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getVerifiedSession();
    assertHasPermission(session, PERMISSIONS.REVIEW_APPLICATIONS);

    const validated = recordHomeVisitSchema.parse(input);
    const app = await findServerApplicationByIdAsync(validated.applicationId);

    if (!app) {
      return { success: false, error: "Application not found" };
    }

    const homeVisitAt = combineInterviewDateTime(validated.homeVisitDate, validated.homeVisitTime);
    if (!homeVisitAt) {
      return { success: false, error: "Home visit date and time could not be understood." };
    }

    const recorded = await recordApplicationMilestones(app.id, { homeVisitAt });
    if (!recorded) {
      return { success: false, error: "Failed to record the home visit." };
    }

    recordAuditLog({
      actorId: session.id,
      actorEmail: session.email,
      actorRole: session.role,
      action: "HOME_VISIT_RECORDED",
      entity: "AdoptionApplication",
      entityId: app.id,
      details: {
        petId: app.petId,
        petName: app.petName,
        applicantName: app.applicantName,
        homeVisitAt,
        coordinatorNotes: validated.coordinatorNotes,
      },
    });

    try {
      revalidatePath("/admin/applications");
    } catch {
      // Safe outside Next.js runtime
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record the home visit";
    return { success: false, error: msg };
  }
}

export async function deleteApplication(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getVerifiedSession();
    assertHasPermission(session, PERMISSIONS.DELETE_APPLICATIONS);

    const ok = await deleteServerApplication(id, session);
    if (!ok) {
      return { success: false, error: "Application not found" };
    }

    try {
      revalidatePath("/admin/applications");
    } catch {
      // Safe outside Next.js runtime
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete application";
    return { success: false, error: msg };
  }
}

/**
 * Reads an application's interview, preferring the structured milestone columns.
 *
 * ceiling: the second branch recovers interviews by regex from the free-text
 * `adminReviewNotes` field, which is how every interview scheduled before the
 * milestone columns existed was recorded, and still serves a meeting whose columns
 * were not written on an application that had none. It should be deleted once no
 * application predating those columns is still open.
 *
 * Only the latest meeting line is read. Scheduling appends one per meeting (#169), oldest
 * first, so an earlier line is a meeting that was moved; when the latest cannot be read, no
 * meeting is shown, as when it replaced the notes.
 *
 * Both branches answer with when, how and where only. The coordinator's instructions go out in
 * the invitation email: on the stored line nothing separates them from what a reviewer typed
 * after them in the internal notes box, so nothing past the closing bracket is read.
 */
function readInterviewDetails(app: AdoptionApplicationRecord): PublicInterviewDetails | undefined {
  if (app.interviewAt) {
    const parts = splitInterviewDateTime(app.interviewAt);
    if (parts) {
      return {
        interviewDate: parts.date,
        interviewTime: parts.time,
        location: app.interviewLocation || "",
        meetingType: app.interviewMeetingType === "video_call" ? "video_call" : "in_person",
      };
    }
  }

  const notes = app.adminReviewNotes;
  if (!notes || !notes.includes(MEET_AND_GREET_NOTE_MARKER)) return undefined;

  const latestMeeting = notes.slice(notes.lastIndexOf(MEET_AND_GREET_NOTE_MARKER));
  // The location stops at the line break too: with the bracket edited away, it would otherwise
  // run on through the reviewers' notes to the next one.
  const match = latestMeeting.match(
    /\[Meet & Greet Scheduled:\s*([0-9-]+)\s*at\s*([0-9:]+)\s*\(([^)]+)\)\s*-\s*Location:[ \t]*([^\]\r\n]+)\]/i
  );
  if (!match) return undefined;

  return {
    interviewDate: match[1],
    interviewTime: match[2],
    meetingType: match[3].toLowerCase().includes("virtual") ? "video_call" : "in_person",
    location: match[4].trim(),
  };
}

/** What the public tracker is told when a lookup fails for any reason but its own input (#299). */
const LOOKUP_UNAVAILABLE_MESSAGE =
  "We could not look up your application right now. Please try again in a few minutes.";

/**
 * Public, rate-limited, privacy-safe status lookup for adoption applicants.
 */
export async function lookupApplicationStatusAction(
  input: TrackApplicationLookupInput
): Promise<{ success: boolean; data?: PublicApplicationTrackingDTO; error?: string }> {
  try {
    const validated = trackApplicationLookupSchema.parse(input);

    // 1. Rate limiting — same two-budget pattern as submitApplication.
    const addressLimit = await checkAddressRateLimit("track-app", 30, 300000);
    if (addressLimit.limited) {
      return {
        success: false,
        error: `Too many lookup attempts. Please wait ${addressLimit.retryAfterSeconds}s before trying again.`,
      };
    }
    const emailLimit = checkRateLimit(`track-app:email:${validated.email}`, 15, 300000);
    if (!emailLimit.success) {
      return {
        success: false,
        error: `Too many lookup attempts. Please wait ${emailLimit.retryAfterSeconds}s before trying again.`,
      };
    }

    // 2. Resolve the claim. The reference code is what the applicant was given;
    //    a bare id is still accepted so applications submitted before reference
    //    codes existed remain trackable.
    const reference = normalizeReferenceCode(validated.referenceId);
    const app = await findServerApplicationByReferenceAsync(reference);

    // Authorization: the reference code alone proves nothing. The email on the
    // record must match, and both misses return the same message so the portal
    // cannot be used to test whether a reference code exists.
    if (!app || app.email.trim().toLowerCase() !== validated.email) {
      return {
        success: false,
        error:
          "No application matching this reference code and email combination was found. Please check your reference code.",
      };
    }

    // 3. Enrich with live pet profile data if available
    const pet = app.petId ? findServerPetById(app.petId) : null;

    // 4. Interview details, structured columns first.
    const interviewDetails = readInterviewDetails(app);

    // 5. Milestone progress, derived from evidence rather than status alone.
    const progress = deriveApplicationProgress({
      status: app.status,
      // A legacy row carries its interview only in the notes; treat a parsed
      // note as the same evidence a real interviewAt column would provide.
      interviewAt: app.interviewAt ?? (interviewDetails ? app.updatedAt : null),
      homeVisitAt: app.homeVisitAt,
    });

    // 6. Construct public-safe sanitized DTO. Built field by field, never
    //    spread: `identification` (NRIC/passport), phone, address and the
    //    reviewers' `adminReviewNotes` must not cross to an unauthenticated
    //    caller, and a future column must not publish itself by being added to
    //    the record.
    const publicDto: PublicApplicationTrackingDTO = {
      id: app.id,
      referenceCode: app.referenceCode,
      petId: app.petId,
      petName: app.petName,
      petBreed: pet?.breed || app.petBreed,
      petSpecies: pet?.species,
      petImage: pet?.image,
      applicantName: app.applicantName,
      status: app.status,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      interviewDetails,
      milestone: progress.currentMilestone,
      milestoneIndex: progress.currentIndex,
      homeVisitAt: app.homeVisitAt ?? null,
    };

    return { success: true, data: publicDto };
  } catch (err: unknown) {
    // Never `err.message`: the caller is anonymous. A ZodError's message is its serialised issue
    // array, and a failed read (strict persistence rethrows one) carries Prisma's or the
    // driver's own text (#299). Same handling as `submitApplication`.
    if (err instanceof ZodError) {
      return { success: false, error: err.issues[0]?.message ?? "Please check your reference code and email." };
    }
    console.error("[lookupApplicationStatusAction] Unexpected failure", describeFailureForLog(err));
    return { success: false, error: LOOKUP_UNAVAILABLE_MESSAGE };
  }
}
