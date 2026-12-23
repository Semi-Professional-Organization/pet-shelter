import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, makeDbApplication, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";
import { getRevalidatedPaths } from "../setup/nextMocks";
import type { AdoptionApplicationRecord } from "@/types/application";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

vi.mock("@/lib/email", () => ({
  sendApplicationConfirmationEmail: vi.fn().mockResolvedValue(undefined),
  sendStaffApplicationAlert: vi.fn().mockResolvedValue(undefined),
  sendApplicationStatusUpdateEmail: vi.fn().mockResolvedValue(undefined),
  sendInterviewInvitationEmail: vi.fn().mockResolvedValue(undefined),
}));

import {
  deleteApplication,
  recordApplicationHomeVisit,
  scheduleApplicationInterview,
  updateApplicationStatus,
} from "@/actions/applications";
import { sendApplicationStatusUpdateEmail, sendInterviewInvitationEmail } from "@/lib/email";
import { findServerApplicationById, insertServerApplication } from "@/lib/server/applicationRepository";
import { HOME_VISIT_NOT_YET_MESSAGE } from "@/lib/validations/application";
import { getAuditLogs, resetAuditLogs } from "@/lib/domain/auditLog";

/**
 * Tier 3a: a save is compared with what the reviewer saw (#364), and a refusal brings the board the
 * server's list (#358).
 *
 * The guarded write compares with what its own transaction read, a moment before. A dialog can have
 * been open for an hour, and its save then replaced a colleague's notes or undid their decision.
 */
const PET_ID = "itest-pet-moved";

/** What the database holds: a colleague has been here since the dialog opened. */
const ROW = makeDbApplication({
  id: "itest-app-moved",
  status: "UNDER_REVIEW",
  petId: PET_ID,
  petName: "Nova",
  applicantName: "Stored Name",
  adminReviewNotes: "Colleague's note.",
});
const NOW = { status: "UNDER_REVIEW" as const, adminReviewNotes: "Colleague's note." };

/** This instance's copy, which must decide nothing: it still holds what the reviewer saw. */
const STALE = {
  ...ROW,
  status: "SUBMITTED",
  applicantName: "Older Name",
  adminReviewNotes: "First note.",
  createdAt: "2026-08-12",
  updatedAt: "2026-08-12",
} as unknown as AdoptionApplicationRecord;

const MEETING = {
  applicationId: ROW.id,
  interviewDate: "2026-12-30",
  interviewTime: "14:00",
  location: "Shelter",
};

const VISIT = { applicationId: ROW.id, homeVisitDate: "2026-01-05", homeVisitTime: "10:00" };

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.mocked(sendApplicationStatusUpdateEmail).mockClear();
  vi.mocked(sendInterviewInvitationEmail).mockClear();
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  // Never dialled: the client is doubled. It makes the database the authority, as in production.
  vi.stubEnv("DATABASE_URL", "postgresql://double.invalid/never-dialled");
  await insertServerApplication(STALE);
  resetAuditLogs();
  double.adoptionApplication.findUnique.mockResolvedValue(ROW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  double.pet.updateMany.mockResolvedValue({ count: 1 });
  await signInAs("SUPER_ADMIN");
});

type Save = Parameters<typeof updateApplicationStatus>[0];
const save = (change: Omit<Save, "id">) => updateApplicationStatus({ id: ROW.id, ...change });

const MOVED = expect.stringMatching(/^Someone else changed this application/);

function expectNothingHappened() {
  expect(double.adoptionApplication.updateMany).not.toHaveBeenCalled();
  expect(double.pet.updateMany).not.toHaveBeenCalled();
  expect(getAuditLogs(100)).toEqual([]);
  expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
  expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
}

describe("a decision saved from an older view of the application", () => {
  it("is refused when the notes changed, and answers with what is stored", async () => {
    const result = await save({
      status: "UNDER_REVIEW",
      adminReviewNotes: "First note. Landlord agreed.",
      seen: { status: "UNDER_REVIEW", adminReviewNotes: "First note." },
    });

    expect(result).toEqual({ success: false, error: MOVED, stored: NOW });
    expectNothingHappened();
  });

  it("is refused when the status changed, so a note cannot undo a decision", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "APPROVED" });

    const result = await save({
      status: "UNDER_REVIEW",
      adminReviewNotes: "Colleague's note. Called again.",
      seen: NOW,
    });

    expect(result).toEqual({ success: false, error: MOVED, stored: { ...NOW, status: "APPROVED" } });
    expectNothingHappened();
  });

  it("is refused for a change of status alone, when the notes it was decided on have moved", async () => {
    const result = await save({ status: "REJECTED", seen: { ...NOW, adminReviewNotes: "First note." } });

    expect(result).toEqual({ success: false, error: MOVED, stored: NOW });
    expectNothingHappened();
  });

  it("goes through when the row is as it was seen, whatever this instance's copy says", async () => {
    expect(await save({ status: "REJECTED", seen: NOW })).toMatchObject({ success: true });
    expect(double.adoptionApplication.updateMany).toHaveBeenCalledTimes(1);
  });

  it("takes empty notes and no notes as the same", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, adminReviewNotes: null });

    expect(await save({ status: "REJECTED", seen: { ...NOW, adminReviewNotes: "" } })).toMatchObject({ success: true });
  });

  it("goes through again when the first save's answer was lost", async () => {
    // The first one committed, so the row holds exactly what it wrote.
    double.adoptionApplication.findUnique.mockResolvedValue({
      ...ROW,
      status: "REJECTED",
      adminReviewNotes: "No garden.",
    });

    const again = await save({
      status: "REJECTED",
      adminReviewNotes: "No garden.",
      seen: { status: "UNDER_REVIEW", adminReviewNotes: "First note." },
    });

    expect(again).toMatchObject({ success: true });
  });

  it("answers with what is stored when the row moved during the transaction itself", async () => {
    double.adoptionApplication.updateMany.mockResolvedValue({ count: 0 });
    double.adoptionApplication.findUnique
      .mockResolvedValueOnce(ROW)
      .mockResolvedValueOnce({ ...ROW, adminReviewNotes: "Written just now." });

    expect(await save({ status: "REJECTED", seen: NOW })).toEqual({
      success: false,
      error: MOVED,
      stored: { ...NOW, adminReviewNotes: "Written just now." },
    });
    expect(getAuditLogs(100)).toEqual([]);
  });

  it("is refused without a word of what was seen, as an older page would send it", async () => {
    const result = await updateApplicationStatus({ id: ROW.id, status: "REJECTED" } as unknown as Save);

    expect(result).toEqual({ success: false, error: expect.stringMatching(/out of date.*Reload/) });
    expectNothingHappened();
  });
});

describe("the same rule with no database, where memory is the store", () => {
  beforeEach(() => vi.stubEnv("DATABASE_URL", ""));

  it("refuses a save made from other notes than the store holds", async () => {
    const result = await save({ status: "UNDER_REVIEW", seen: { status: "SUBMITTED", adminReviewNotes: "Older still." } });

    expect(result).toEqual({
      success: false,
      error: MOVED,
      stored: { status: "SUBMITTED", adminReviewNotes: "First note." },
    });
    expect(findServerApplicationById(ROW.id)?.status).toBe("SUBMITTED");
  });
});

describe("a meet and greet scheduled from an older view", () => {
  it("is refused when the status changed", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "REJECTED" });

    const result = await scheduleApplicationInterview({ ...MEETING, seen: { status: "UNDER_REVIEW" } });

    expect(result).toEqual({ success: false, error: MOVED, stored: { ...NOW, status: "REJECTED" } });
    expectNothingHappened();
  });

  it("is added after notes a colleague wrote meanwhile: it replaces nothing", async () => {
    const result = await scheduleApplicationInterview({ ...MEETING, seen: { status: "UNDER_REVIEW" } });

    expect(result).toEqual({ success: true, status: "UNDER_REVIEW" });
    expect(double.adoptionApplication.updateMany.mock.calls[0][0].data.adminReviewNotes).toMatch(
      /^Colleague's note\.\n\n\[Meet & Greet Scheduled:/
    );
  });

  it("goes through again when the first one's answer was lost", async () => {
    // Seen as Submitted; the first request moved it to Under Review.
    expect(await scheduleApplicationInterview({ ...MEETING, seen: { status: "SUBMITTED" } })).toMatchObject({
      success: true,
    });
  });
});

describe("a second approval for one animal", () => {
  const RIVAL = { applicantName: "Aisha Rahman" };
  const approve = () => save({ status: "APPROVED", seen: NOW });

  it("is refused after the animal is locked, and says who holds the first", async () => {
    double.adoptionApplication.findFirst.mockResolvedValue(RIVAL);

    const result = await approve();

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/^Nova already has an approved application, from Aisha Rahman/);
    expect(double.adoptionApplication.findFirst).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        // An animal that came back is no longer Adopted, and its old approval must not hold up the next.
        where: { petId: PET_ID, id: { not: ROW.id }, status: "APPROVED", pet: { status: "Adopted" } },
      })
    );
    // Before the lock, two approvals at once could each miss the other.
    const [lock] = double.$queryRaw.mock.invocationCallOrder;
    expect(lock).toBeLessThan(double.adoptionApplication.findFirst.mock.invocationCallOrder[0]);
    expectNothingHappened();
  });

  it("does not look when the application is already approved, so its notes can still be saved", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "APPROVED" });
    double.adoptionApplication.findFirst.mockResolvedValue(RIVAL);

    expect(
      await save({ status: "APPROVED", adminReviewNotes: "Collected.", seen: { ...NOW, status: "APPROVED" } })
    ).toMatchObject({ success: true });
  });
});

describe("the board after a refusal", () => {
  const refreshed = () => getRevalidatedPaths().map(({ path }) => path);
  const BOARD = "/admin/applications";
  const moved = { status: "UNDER_REVIEW" as const, seen: { status: "SUBMITTED" as const, adminReviewNotes: "" } };

  it.each([
    ["a decision made on an older view", () => save(moved), undefined],
    ["a transition the graph refuses", () => save({ status: "SUBMITTED", seen: { ...NOW, status: "UNDER_REVIEW" } }), "APPROVED" as const],
    [
      "a meeting for a status that changed",
      () => scheduleApplicationInterview({ ...MEETING, seen: { status: "REJECTED" } }),
      undefined,
    ],
  ])("is refreshed after %s", async (_label, change, status) => {
    if (status) double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status });

    expect(await change()).toMatchObject({ success: false });
    expect(refreshed()).toContain(BOARD);
  });

  it.each([
    ["a decision", () => save({ status: "REJECTED", seen: NOW })],
    ["a meeting", () => scheduleApplicationInterview({ ...MEETING, seen: { status: "UNDER_REVIEW" } })],
    ["a home visit", () => recordApplicationHomeVisit(VISIT)],
    ["a deletion", () => deleteApplication(ROW.id)],
  ] as const)("is refreshed, and told the row is gone, by %s of a deleted application", async (_label, change) => {
    double.adoptionApplication.findUnique.mockResolvedValue(null);
    const noRecord = Object.assign(new Error("No record"), { code: "P2025" });
    double.adoptionApplication.update.mockRejectedValue(noRecord);
    double.adoptionApplication.delete.mockRejectedValue(noRecord);

    expect(await change()).toEqual({ success: false, error: "Application not found", gone: true });
    expect(refreshed()).toContain(BOARD);
    expect(getAuditLogs(100)).toEqual([]);
  });

  it.each([
    ["a decision", () => save({ status: "REJECTED", seen: NOW })],
    ["a meeting", () => scheduleApplicationInterview({ ...MEETING, seen: { status: "UNDER_REVIEW" } })],
    ["a home visit", () => recordApplicationHomeVisit(VISIT)],
    ["a deletion", () => deleteApplication(ROW.id)],
  ] as const)("is left alone after %s nobody could confirm", async (_label, change) => {
    const silenced = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lost = new Error("Connection terminated unexpectedly");
    double.$transaction.mockRejectedValue(lost);
    // The read too: this instance's copy lacks the row, which must not pass for a deleted one.
    double.adoptionApplication.findUnique.mockRejectedValue(lost);
    double.adoptionApplication.update.mockRejectedValue(lost);
    double.adoptionApplication.delete.mockRejectedValue(lost);

    const result = await change();
    silenced.mockRestore();

    expect(result).toEqual({ success: false, error: expect.stringMatching(/^We could not confirm that/) });
    expect(refreshed()).toEqual([]);
  });
});

describe("a home visit", () => {
  it("is refused while it is still to come, and writes nothing", async () => {
    const result = await recordApplicationHomeVisit({ ...VISIT, homeVisitDate: "2999-01-05" });

    expect(result).toEqual({ success: false, error: HOME_VISIT_NOT_YET_MESSAGE });
    expect(double.adoptionApplication.update).not.toHaveBeenCalled();
    expect(getAuditLogs(100)).toEqual([]);
  });

  it("is audited from the row it wrote, not from this instance's older copy", async () => {
    double.adoptionApplication.update.mockResolvedValue(ROW);

    expect(await recordApplicationHomeVisit(VISIT)).toEqual({ success: true });

    expect(getAuditLogs(100)).toEqual([
      expect.objectContaining({
        action: "HOME_VISIT_RECORDED",
        entityId: ROW.id,
        details: expect.objectContaining({ applicantName: "Stored Name", petName: "Nova", petId: PET_ID }),
      }),
    ]);
  });
});

describe("a deletion", () => {
  it("is audited from the row it deleted, not from this instance's older copy", async () => {
    double.adoptionApplication.delete.mockResolvedValue(ROW);

    expect(await deleteApplication(ROW.id)).toEqual({ success: true });

    expect(getAuditLogs(100)).toEqual([
      expect.objectContaining({
        action: "APPLICATION_DELETED",
        entityId: ROW.id,
        details: { applicantName: "Stored Name", petName: "Nova" },
      }),
    ]);
    expect(findServerApplicationById(ROW.id)).toBeNull();
  });
});
