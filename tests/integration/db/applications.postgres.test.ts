import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { signInAs, TEST_ADMIN_ACTOR, type TestIdentity } from "../../setup/authSession";
import { ROLES } from "@/lib/security/permissions";
import type { AdoptionApplicationRecord } from "@/types/application";
import { requireDatabaseUrl, assertDatabaseReachable, isDatabaseReady } from "./support/database";

// No mail leaves a test; the four senders these actions reach answer at once.
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendApplicationConfirmationEmail: vi.fn(async () => undefined),
  sendStaffApplicationAlert: vi.fn(async () => undefined),
  sendApplicationStatusUpdateEmail: vi.fn(async () => undefined),
  sendInterviewInvitationEmail: vi.fn(async () => undefined),
}));

import {
  submitApplication,
  lookupApplicationStatusAction,
  scheduleApplicationInterview,
  recordApplicationHomeVisit,
  updateApplicationStatus,
} from "@/actions/applications";
import {
  atomicUpdateApplicationStatus,
  findServerApplicationByIdAsync,
  findServerApplicationByReferenceAsync,
  getServerApplications,
  insertServerApplication,
} from "@/lib/server/applicationRepository";
import { generateReferenceCode } from "@/lib/domain/applicationWorkflow";
import { flushAuditLogWrites } from "@/lib/domain/auditLog";

/**
 * Tier 3b: an adoption application's life against a real PostgreSQL server.
 *
 * The Tier-3a suites beside the code (`trackingLookupReadsTheDatabase`,
 * `approvalClosesWhatTheDatabaseClosed`) answer Prisma with a double, so they prove what the
 * repository asks for, not what Postgres does with it: that `id` is compared case and all, that
 * `updateManyAndReturn` exists on this client and adapter and returns the rows it changed, and
 * that a `petId` of NULL matches nothing. This file asks the server.
 *
 * **The mirror is cold at the start of every test.** The harness resets the in-memory store
 * before each one, as a request landing on another serverless instance would find it, so each
 * step reads what Postgres holds and not what an earlier step left in this process. The steps
 * of the first `describe` run in order and share one application.
 *
 * Fails against `src/lib/server/applicationRepository.ts` and `src/actions/applications.ts` as
 * they stood on origin/main at 2026-12-16 (#169, #206, #215, #300).
 */

const RUN = crypto.randomUUID();
/** Every pet and application this file creates, and therefore all it may delete. */
const PET_A = `probe-2999-pet-${crypto.randomUUID()}`;
const PET_B = `probe-2999-pet-${crypto.randomUUID()}`;
/** Two animals share this name. Not "Milo": the seed already holds an open application for its Milo. */
const TWIN = `Probe Twin ${RUN}`;
const EMAIL = `probe.${RUN}@example.test`;
/**
 * Who reviews the applications. This file's own `users` row rather than a seeded one, so it does not
 * depend on which accounts the seed creates or suspends.
 */
const COORDINATOR: TestIdentity = {
  id: `probe-2999-staff-${RUN}`,
  email: `coordinator.${RUN}@example.test`,
  name: "Probe Coordinator",
  role: ROLES.VOLUNTEER_COORDINATOR,
};

const trackedApplicationIds = new Set<string>();
const trackedPetIds = new Set<string>([PET_A, PET_B]);

const MEETING = {
  interviewDate: "2999-02-01",
  interviewTime: "14:00",
  meetingType: "in_person" as const,
  location: "Hope for Strays Shelter, Petaling Jaya",
  coordinatorNotes: "Bring the resident dog.",
  notifyApplicant: true,
  seen: { status: "UNDER_REVIEW" as const },
};

function probeApplicationId(): string {
  const id = `probe-2999-app-${crypto.randomUUID()}`;
  trackedApplicationIds.add(id);
  return id;
}

/** Runs `whileHeld` while another session holds the rows `lock` touched, then lets that session commit. */
async function whileAnotherSessionHolds(
  lock: (tx: Prisma.TransactionClient) => Promise<unknown>,
  whileHeld: () => Promise<void>
): Promise<void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = () => {};
  const holding = new Promise<void>((resolve) => (held = resolve));
  const holder = prisma.$transaction(
    async (tx) => {
      await lock(tx);
      held();
      await released;
    },
    { timeout: 20_000 }
  );
  try {
    // A holder that failed to take its lock ends the test here, instead of never holding.
    await Promise.race([holding, holder]);
    await whileHeld();
  } finally {
    release();
    await holder;
  }
}

/** Statements in this database waiting for a row somebody else has locked. */
async function countBlockedWrites(): Promise<number> {
  const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
    SELECT count(*)::int AS blocked FROM pg_stat_activity
     WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return blocked;
}

const MOVED_MEANWHILE = {
  success: false,
  error: expect.stringMatching(/^Someone else changed this application/),
};

async function createProbePet(id: string): Promise<void> {
  await prisma.pet.create({
    data: {
      id,
      name: TWIN,
      species: "dog",
      breed: "Mixed",
      gender: "Male",
      size: "Medium",
      weight: "12kg",
      status: "Available",
      adoptionFee: "RM 200",
      description: "A probe animal for the applications suite.",
      rescueStory: "Created by tests/integration/db/applications.postgres.test.ts.",
      image: "/images/pets/placeholder.jpg",
      galleryImages: [],
      tags: [],
      intakeDate: "2999-01-01",
    },
  });
}

/** An application row written straight into Postgres, bypassing the repository and its mirror. */
async function createRowInPostgres(overrides: {
  petId: string | null;
  petName: string;
  status: "SUBMITTED" | "UNDER_REVIEW" | "APPROVED";
  adminReviewNotes?: string;
}): Promise<string> {
  const id = probeApplicationId();
  await prisma.adoptionApplication.create({
    data: {
      id,
      applicantName: `Applicant ${id}`,
      email: `${id}@example.test`,
      phone: "012-3456789",
      address: "Petaling Jaya, Selangor",
      housingType: "landed_terrace",
      ...overrides,
    },
  });
  return id;
}

/** A record for `insertServerApplication`, which writes Postgres and then the mirror. */
function record(petId: string, status: "SUBMITTED" | "UNDER_REVIEW"): AdoptionApplicationRecord {
  const id = probeApplicationId();
  return {
    id,
    petId,
    petName: TWIN,
    applicantName: `Applicant ${id}`,
    email: `${id}@example.test`,
    phone: "012-3456789",
    address: "Petaling Jaya, Selangor",
    housingType: "landed_terrace",
    hasFencedYard: "yes",
    currentPets: "none",
    householdExperience: "experienced",
    status,
    adminReviewNotes: "",
    createdAt: "2999-01-15",
    updatedAt: "2999-01-15",
  } as AdoptionApplicationRecord;
}

/**
 * Puts a row written straight into Postgres into this instance's mirror, the way production
 * does: a reviewer moving it on here. It cannot go through `insertServerApplication`, which
 * would write a NULL `petId` as `""` and fail its foreign key.
 */
async function warmMirrorWith(id: string): Promise<void> {
  const moved = await atomicUpdateApplicationStatus(id, "UNDER_REVIEW", undefined, TEST_ADMIN_ACTOR);
  expect(moved).toEqual({ success: true, application: expect.objectContaining({ id }) });
}

async function statusesInPostgres(ids: string[]): Promise<Record<string, string>> {
  const rows = await prisma.adoptionApplication.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true },
  });
  return Object.fromEntries(rows.map((row) => [row.id, row.status]));
}

function statusInMirror(id: string): string | undefined {
  return getServerApplications().find((app) => app.id === id)?.status;
}

async function autoRejectionAuditRows(): Promise<Array<{ targetId: string | null; metadata: unknown }>> {
  await flushAuditLogWrites();
  return prisma.auditLog.findMany({
    where: {
      action: "APPLICATION_AUTO_REJECTED_DUE_TO_ADOPTION",
      targetId: { in: [...trackedApplicationIds] },
    },
    select: { targetId: true, metadata: true },
  });
}

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
  await createProbePet(PET_A);
  await createProbePet(PET_B);
});

beforeEach(async () => {
  await signInAs(COORDINATOR);
});

// The harness clears the set of pending audit writes before each test, so one still in flight
// would land after `afterAll` had deleted its rows. Draining here leaves none behind.
afterEach(async () => {
  await flushAuditLogWrites();
});

afterAll(async () => {
  if (isDatabaseReady()) {
    await flushAuditLogWrites();
    const targetIds = [...trackedApplicationIds, ...trackedPetIds];
    await prisma.auditLog.deleteMany({ where: { targetId: { in: targetIds } } });
    await prisma.adoptionApplication.deleteMany({ where: { id: { in: [...trackedApplicationIds] } } });
    await prisma.pet.deleteMany({ where: { id: { in: [...trackedPetIds] } } });
    // Its sessions go with it.
    await prisma.user.deleteMany({ where: { id: COORDINATOR.id } });
  }
  await disconnectPrisma();
});

describe("an application from submission to approval, on Postgres", () => {
  let submitted: AdoptionApplicationRecord | undefined;

  function theApplication(): AdoptionApplicationRecord {
    if (!submitted) throw new Error("The submission step did not complete; every later step needs its application.");
    return submitted;
  }

  it("submits an application for the animal and stores it in Postgres", async () => {
    const result = await submitApplication({
      petId: PET_A,
      petName: TWIN,
      applicantName: "Probe Applicant",
      email: EMAIL,
      phone: "012-3456789",
      identification: "990101-14-5555",
      address: "No. 1, Jalan Probe, Petaling Jaya",
      housingType: "landed_terrace",
      hasFencedYard: "yes",
      landlordApproval: "owner_occupied",
      currentPets: "none",
      householdExperience: "experienced",
      vetClinic: "Probe Veterinary Clinic",
      dailyAloneHours: "under_4",
    });

    expect(result.success).toBe(true);
    submitted = result.data;
    const app = theApplication();
    trackedApplicationIds.add(app.id);

    const row = await prisma.adoptionApplication.findUnique({ where: { id: app.id } });
    expect(row).toMatchObject({
      petId: PET_A,
      petName: TWIN,
      status: "SUBMITTED",
      referenceCode: app.referenceCode,
    });
  });

  it("finds it by its reference code and by the lower-case id an emailed tracking link carries", async () => {
    const app = theApplication();
    // The guard: the id is lower case, so the second lookup is the emailed link's case (#300).
    expect(app.id).toBe(app.id.toLowerCase());

    for (const referenceId of [app.referenceCode!, app.id, app.id.toUpperCase()]) {
      const lookup = await lookupApplicationStatusAction({ referenceId, email: EMAIL });
      expect({ referenceId, success: lookup.success, id: lookup.data?.id }).toEqual({
        referenceId,
        success: true,
        id: app.id,
      });
    }
  });

  it("appends the meet and greet after the review notes Postgres holds, which it used to replace", async () => {
    const app = theApplication();
    const reviewed = await atomicUpdateApplicationStatus(
      app.id,
      "UNDER_REVIEW",
      "Reference call done.",
      TEST_ADMIN_ACTOR
    );
    expect(reviewed).toEqual({ success: true, application: expect.objectContaining({ id: app.id }) });

    const scheduled = await scheduleApplicationInterview({ applicationId: app.id, ...MEETING });

    const row = await prisma.adoptionApplication.findUnique({ where: { id: app.id } });
    expect(row?.adminReviewNotes).toBe(
      "Reference call done.\n\n" +
        "[Meet & Greet Scheduled: 2999-02-01 at 14:00 (In-Person Visit) - Location: Hope for Strays Shelter, Petaling Jaya] Bring the resident dog."
    );
    expect(scheduled).toMatchObject({ success: true, status: "UNDER_REVIEW" });
    expect(row?.interviewAt?.toISOString()).toBe("2999-02-01T14:00:00.000Z");

    // The applicant receives none of the review notes (owner's decision on PR #334, 2026-12-18).
    const lookup = await lookupApplicationStatusAction({ referenceId: app.referenceCode!, email: EMAIL });
    expect(JSON.stringify(lookup)).not.toContain("Reference call done.");
    expect(lookup.data?.interviewDetails).toMatchObject({ interviewDate: "2999-02-01", interviewTime: "14:00" });
    expect(lookup.data?.milestone).toBe("INTERVIEW");
  });

  it("records the home visit, and the tracking lookup then reports that step", async () => {
    const app = theApplication();

    const recorded = await recordApplicationHomeVisit({
      applicationId: app.id,
      homeVisitDate: "2026-01-08",
      homeVisitTime: "10:30",
    });

    expect(recorded).toEqual({ success: true });
    const row = await prisma.adoptionApplication.findUnique({ where: { id: app.id } });
    expect(row?.homeVisitAt?.toISOString()).toBe("2026-01-08T10:30:00.000Z");

    const lookup = await lookupApplicationStatusAction({ referenceId: app.referenceCode!, email: EMAIL });
    expect(lookup.data).toMatchObject({
      milestone: "HOME_VISIT",
      homeVisitAt: "2026-01-08T10:30:00.000Z",
    });
  });

  it("closes, in Postgres, the mirror and the audit log, exactly the animal's other open applications", async () => {
    const app = theApplication();

    // Open for the same animal: one this instance's mirror holds, one only Postgres holds.
    const sameAnimalWarm = record(PET_A, "UNDER_REVIEW");
    await insertServerApplication(sameAnimalWarm);
    const sameAnimalCold = await createRowInPostgres({ petId: PET_A, petName: TWIN, status: "SUBMITTED" });
    // Open, and must stay open: the other animal with the same name, and two legacy rows with
    // no animal at all, one of them carrying the name.
    const twinAnimal = record(PET_B, "UNDER_REVIEW");
    await insertServerApplication(twinAnimal);
    const legacyTwinName = await createRowInPostgres({ petId: null, petName: TWIN, status: "SUBMITTED" });
    const legacyOtherName = await createRowInPostgres({ petId: null, petName: `Probe Other ${RUN}`, status: "SUBMITTED" });
    await warmMirrorWith(legacyTwinName);
    await warmMirrorWith(legacyOtherName);

    const approved = await atomicUpdateApplicationStatus(app.id, "APPROVED", "Approved after the home visit.", TEST_ADMIN_ACTOR);
    // Whom to tell (#387): from the rows Postgres changed, the cold one included, and no review notes.
    expect(approved.success).toBe(true);
    const told = (id: string) => ({
      id,
      petName: TWIN,
      applicantName: `Applicant ${id}`,
      email: `${id}@example.test`,
      phone: "012-3456789",
    });
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect.soft([...((approved.success && approved.turnedDown) || [])].sort(byId)).toEqual(
      [told(sameAnimalWarm.id), told(sameAnimalCold)].sort(byId)
    );

    // Three places, checked softly so a failure reports every one that disagrees. Postgres:
    expect.soft(
      await statusesInPostgres([app.id, sameAnimalWarm.id, sameAnimalCold, twinAnimal.id, legacyTwinName, legacyOtherName])
    ).toEqual({
      [app.id]: "APPROVED",
      [sameAnimalWarm.id]: "REJECTED",
      [sameAnimalCold]: "REJECTED",
      [twinAnimal.id]: "UNDER_REVIEW",
      [legacyTwinName]: "UNDER_REVIEW",
      [legacyOtherName]: "UNDER_REVIEW",
    });
    const closedRow = await prisma.adoptionApplication.findUnique({ where: { id: sameAnimalCold } });
    expect.soft(closedRow?.adminReviewNotes).toMatch(
      new RegExp(`^Automatically closed: ${TWIN} was adopted by an approved applicant on \\d{4}-\\d{2}-\\d{2}\\.$`)
    );
    const pets = await prisma.pet.findMany({ where: { id: { in: [PET_A, PET_B] } }, select: { id: true, status: true } });
    expect.soft(Object.fromEntries(pets.map((pet) => [pet.id, pet.status]))).toEqual({
      [PET_A]: "Adopted",
      [PET_B]: "Available",
    });

    // The mirror: the rows it held follow Postgres, the twin and the legacy rows included.
    expect.soft({
      sameAnimalWarm: statusInMirror(sameAnimalWarm.id),
      twinAnimal: statusInMirror(twinAnimal.id),
      legacyTwinName: statusInMirror(legacyTwinName),
      legacyOtherName: statusInMirror(legacyOtherName),
    }).toEqual({
      sameAnimalWarm: "REJECTED",
      twinAnimal: "UNDER_REVIEW",
      legacyTwinName: "UNDER_REVIEW",
      legacyOtherName: "UNDER_REVIEW",
    });

    // The audit log: one row per application Postgres closed, the cold one included, and no other.
    const audited = await autoRejectionAuditRows();
    expect.soft(audited.map((row) => row.targetId).sort()).toEqual([sameAnimalWarm.id, sameAnimalCold].sort());
    for (const row of audited) {
      expect.soft(row.metadata).toEqual({ approvedApplicationId: app.id, petId: PET_A });
    }
  });
});

/**
 * #360: the closing note was written as the whole of each closed application's review notes, one
 * value for every row, so what reviewers had written on them was lost.
 */
describe("the notes of the applications an approval closes, on Postgres", () => {
  it("keeps each one's own notes, with the closing note after them, in Postgres and the mirror", async () => {
    const petId = `probe-2999-pet-${crypto.randomUUID()}`;
    trackedPetIds.add(petId);
    await createProbePet(petId);
    const meeting = "[Meet & Greet Scheduled: 2999-03-01 at 11:00 (In-Person Visit) - Location: Shelter]";
    const open = (adminReviewNotes?: string, status: "SUBMITTED" | "UNDER_REVIEW" = "UNDER_REVIEW") =>
      createRowInPostgres({ petId, petName: TWIN, status, adminReviewNotes });
    const approved = await open("The one approved.");
    const noted = await open("Landlord agreed.\n", "SUBMITTED");
    const sameNote = await open("Landlord agreed.\n");
    const withMeeting = await open(`Called twice.\n\n${meeting}`);
    const unnoted = await open();
    // In this instance's mirror with an older note than Postgres holds, so a mirror built from its
    // own copy rather than from the row the transaction changed would show.
    await warmMirrorWith(noted);
    await prisma.adoptionApplication.update({ where: { id: noted }, data: { adminReviewNotes: "Landlord refused." } });

    expect(await atomicUpdateApplicationStatus(approved, "APPROVED", undefined, TEST_ADMIN_ACTOR)).toMatchObject({
      success: true,
    });

    const rows = await prisma.adoptionApplication.findMany({
      where: { petId },
      select: { id: true, status: true, adminReviewNotes: true },
    });
    const closing = `Automatically closed: ${TWIN} was adopted by an approved applicant on ${new Date().toISOString().slice(0, 10)}.`;
    expect(Object.fromEntries(rows.map((row) => [row.id, [row.status, row.adminReviewNotes]]))).toEqual({
      [approved]: ["APPROVED", "The one approved."],
      [noted]: ["REJECTED", `Landlord refused.\n\n${closing}`],
      [sameNote]: ["REJECTED", `Landlord agreed.\n\n${closing}`],
      [withMeeting]: ["REJECTED", `Called twice.\n\n${meeting}\n\n${closing}`],
      [unnoted]: ["REJECTED", closing],
    });
    expect(getServerApplications().find((app) => app.id === noted)?.adminReviewNotes).toBe(
      `Landlord refused.\n\n${closing}`
    );

    // The applicant is told of the closure and of their own meeting, and none of the notes.
    const lookup = await lookupApplicationStatusAction({
      referenceId: withMeeting,
      email: `${withMeeting}@example.test`,
    });
    expect(lookup.data).toMatchObject({
      status: "REJECTED",
      milestone: "DECISION",
      interviewDetails: { interviewDate: "2999-03-01", interviewTime: "11:00", location: "Shelter" },
    });
    expect(JSON.stringify(lookup)).not.toMatch(/Called twice|Automatically closed/);
  });
});

describe("two reviewers at once, on Postgres", () => {
  it("lets one of two approvals for an animal through and refuses the other, without a deadlock", async () => {
    const petId = `probe-2999-pet-${crypto.randomUUID()}`;
    trackedPetIds.add(petId);
    await createProbePet(petId);
    const first = await createRowInPostgres({ petId, petName: TWIN, status: "UNDER_REVIEW" });
    const second = await createRowInPostgres({ petId, petName: TWIN, status: "UNDER_REVIEW" });
    let approvals: ReturnType<typeof atomicUpdateApplicationStatus>[] = [];

    // Both approvals reach the animal while it is held, so neither can finish before the other starts.
    await whileAnotherSessionHolds(
      (tx) => tx.pet.update({ where: { id: petId }, data: { weight: "13kg" } }),
      async () => {
        approvals = [first, second].map((id) =>
          atomicUpdateApplicationStatus(id, "APPROVED", undefined, TEST_ADMIN_ACTOR)
        );
        await expect.poll(countBlockedWrites, { timeout: 10_000 }).toBe(2);
      }
    );
    const results = await Promise.all(approvals);

    expect(results.filter((result) => result.success)).toHaveLength(1);
    expect(results.filter((result) => !result.success)).toEqual([
      { success: false, error: expect.stringMatching(/already has an approved application, from Applicant probe-/) },
    ]);
    expect(Object.values(await statusesInPostgres([first, second])).sort()).toEqual(["APPROVED", "REJECTED"]);
    const pet = await prisma.pet.findUnique({ where: { id: petId }, select: { status: true } });
    expect(pet?.status).toBe("Adopted");
  }, 30_000);

  it("refuses a meet and greet built from notes a colleague was changing, and keeps the colleague's", async () => {
    const id = await createRowInPostgres({
      petId: PET_B,
      petName: TWIN,
      status: "UNDER_REVIEW",
      adminReviewNotes: "Reference call pending.",
    });
    let scheduling: ReturnType<typeof scheduleApplicationInterview> | undefined;

    await whileAnotherSessionHolds(
      (tx) => tx.adoptionApplication.update({ where: { id }, data: { adminReviewNotes: "Reference call done." } }),
      async () => {
        scheduling = scheduleApplicationInterview({ applicationId: id, ...MEETING });
        await expect.poll(countBlockedWrites, { timeout: 10_000 }).toBe(1);
      }
    );

    expect(await scheduling).toEqual({
      ...MOVED_MEANWHILE,
      stored: { status: "UNDER_REVIEW", adminReviewNotes: "Reference call done." },
    });
    const row = await prisma.adoptionApplication.findUnique({ where: { id } });
    expect(row).toMatchObject({ status: "UNDER_REVIEW", adminReviewNotes: "Reference call done.", interviewAt: null });
  }, 30_000);
});

describe("a save made from an older view, on Postgres", () => {
  /** An application whose notes and status a colleague changed after the reviewer opened it (#364). */
  it("keeps the colleague's note and decision, and answers with them", async () => {
    const id = await createRowInPostgres({ petId: null, petName: TWIN, status: "APPROVED", adminReviewNotes: "Approved by phone." });

    const saved = await updateApplicationStatus({
      id,
      status: "UNDER_REVIEW",
      adminReviewNotes: "Called twice.",
      seen: { status: "UNDER_REVIEW", adminReviewNotes: "" },
    });

    expect(saved).toEqual({ ...MOVED_MEANWHILE, stored: { status: "APPROVED", adminReviewNotes: "Approved by phone." } });
    const row = await prisma.adoptionApplication.findUnique({ where: { id } });
    expect(row).toMatchObject({ status: "APPROVED", adminReviewNotes: "Approved by phone." });
  });
});

describe("a second approval for one animal, on Postgres", () => {
  const approve = (id: string) => atomicUpdateApplicationStatus(id, "APPROVED", undefined, TEST_ADMIN_ACTOR);

  it("is refused while the first adoption stands, and allowed once the animal has come back", async () => {
    const petId = `probe-2999-pet-${crypto.randomUUID()}`;
    trackedPetIds.add(petId);
    await createProbePet(petId);
    const first = await createRowInPostgres({ petId, petName: TWIN, status: "UNDER_REVIEW" });
    expect(await approve(first)).toMatchObject({ success: true });
    // Reopened or received after the approval, which closed the applications of its own time.
    const second = await createRowInPostgres({ petId, petName: TWIN, status: "UNDER_REVIEW" });

    expect(await approve(second)).toEqual({
      success: false,
      error: expect.stringContaining(`from Applicant ${first}`),
    });
    expect(await statusesInPostgres([first, second])).toEqual({ [first]: "APPROVED", [second]: "UNDER_REVIEW" });

    // The same approval, taken back and given again.
    await atomicUpdateApplicationStatus(first, "UNDER_REVIEW", undefined, TEST_ADMIN_ACTOR);
    expect(await approve(first)).toMatchObject({ success: true });

    // That closed the second. The animal is returned, and its next family is considered.
    await prisma.pet.update({ where: { id: petId }, data: { status: "Available" } });
    const third = await createRowInPostgres({ petId, petName: TWIN, status: "UNDER_REVIEW" });
    expect(await approve(third)).toMatchObject({ success: true });
  });
});

describe("approving a legacy application with no animal, on Postgres", () => {
  it("closes no other application, though they share its empty petId", async () => {
    const legacy = await createRowInPostgres({ petId: null, petName: `Probe Legacy ${RUN}`, status: "SUBMITTED" });
    const otherLegacy = await createRowInPostgres({ petId: null, petName: `Probe Other Legacy ${RUN}`, status: "SUBMITTED" });
    await warmMirrorWith(legacy);
    await warmMirrorWith(otherLegacy);

    const approved = await atomicUpdateApplicationStatus(legacy, "APPROVED", "Approved.", TEST_ADMIN_ACTOR);

    expect(approved).toEqual({ success: true, application: expect.objectContaining({ id: legacy }) });
    expect.soft(await statusesInPostgres([legacy, otherLegacy])).toEqual({
      [legacy]: "APPROVED",
      [otherLegacy]: "UNDER_REVIEW",
    });
    expect.soft(statusInMirror(otherLegacy)).toBe("UNDER_REVIEW");
    const audited = await autoRejectionAuditRows();
    const closedByThisApproval = audited.filter(
      (row) => (row.metadata as { approvedApplicationId?: string } | null)?.approvedApplicationId === legacy
    );
    expect.soft(closedByThisApproval).toEqual([]);
  });
});

describe("a single-application read Postgres answers with no row, on Postgres", () => {
  it("is an answer: the readers return null and the tracker finds nothing, whatever the mirror holds", async () => {
    // Inserted through the repository, so both Postgres and the mirror hold it; then deleted from
    // Postgres alone. A fixture id would not do: the seed upserts app-001 to app-003.
    const orphan = { ...record(PET_B, "SUBMITTED"), referenceCode: generateReferenceCode(new Date("2999-01-15T00:00:00Z")) };
    await insertServerApplication(orphan);
    await prisma.adoptionApplication.delete({ where: { id: orphan.id } });
    // The guard: only the mirror holds it now.
    expect(statusInMirror(orphan.id)).toBe("SUBMITTED");

    expect(await findServerApplicationByIdAsync(orphan.id)).toBeNull();
    expect(await findServerApplicationByReferenceAsync(orphan.referenceCode)).toBeNull();
    expect(await findServerApplicationByReferenceAsync(orphan.id)).toBeNull();

    const lookup = await lookupApplicationStatusAction({ referenceId: orphan.referenceCode, email: orphan.email });
    expect(lookup.success).toBe(false);
    expect(lookup.data).toBeUndefined();
  });
});
