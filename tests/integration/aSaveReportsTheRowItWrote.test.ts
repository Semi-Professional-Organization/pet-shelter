import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import {
  asTheNextTransactionStarts,
  getPrismaDouble,
  makeDbApplication,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
import { signInAs, TEST_ADMIN_ACTOR } from "../setup/authSession";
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

import { scheduleApplicationInterview } from "@/actions/applications";
import { sendInterviewInvitationEmail } from "@/lib/email";
import {
  atomicUpdateApplicationStatus,
  findServerApplicationById,
  insertServerApplication,
} from "@/lib/server/applicationRepository";
import { getAuditLogs, resetAuditLogs } from "@/lib/domain/auditLog";

/**
 * Tier 3a: with a database, a save works from the row its transaction read, and from nothing else.
 *
 * What followed the commit was built from this instance's mirror, so the audit entry could name a
 * status the database never moved from (#355, #443). Scheduling worked out the status from a read
 * made before the transaction, so it could approve an application again (#398), and wrote the
 * interview columns in a second statement whose failure nobody heard of (#359).
 */
const PET_ID = "itest-pet-row";

const ROW = makeDbApplication({
  id: "itest-app-row",
  status: "UNDER_REVIEW",
  petId: PET_ID,
  petName: "Nova",
  applicantName: "Stored Name",
  email: "stored@example.test",
  adminReviewNotes: "Stored note.",
  homeVisitAt: new Date("2026-12-01T10:00:00.000Z"),
});

/** The same application as this instance last saw it, before others changed the row. */
const STALE = {
  ...ROW,
  status: "SUBMITTED",
  applicantName: "Older Name",
  email: "older@example.test",
  adminReviewNotes: "Older note.",
  homeVisitAt: null,
  createdAt: "2026-08-12",
  updatedAt: "2026-08-12",
} as unknown as AdoptionApplicationRecord;

const MEETING = {
  applicationId: ROW.id,
  interviewDate: "2026-12-30",
  interviewTime: "14:00",
  location: "Shelter",
  meetingType: "video_call" as const,
  notifyApplicant: true,
  seen: { status: "UNDER_REVIEW" as const },
};
const MEETING_NOTE = "[Meet & Greet Scheduled: 2026-12-30 at 14:00 (Virtual Video Call) - Location: Shelter]";

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.mocked(sendInterviewInvitationEmail).mockClear();
  await insertServerApplication(STALE);
  resetAuditLogs();
  double.adoptionApplication.findUnique.mockResolvedValue(ROW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  double.pet.updateMany.mockResolvedValue({ count: 1 });
  await signInAs("COORDINATOR");
});

const auditEntry = (action: string) => getAuditLogs(100).find((entry) => entry.action === action);

const save = (status: "UNDER_REVIEW" | "APPROVED" | "REJECTED", notes?: string) =>
  atomicUpdateApplicationStatus(ROW.id, status, notes, TEST_ADMIN_ACTOR);

describe("a decision on an instance whose copy is older than the row", () => {
  it("audits the status the row moved from and the applicant it names", async () => {
    expect(await save("APPROVED")).toMatchObject({ success: true });

    expect(auditEntry("APPLICATION_STATUS_APPROVED")?.details).toMatchObject({
      before: "UNDER_REVIEW",
      after: "APPROVED",
    });
    expect(auditEntry("PET_STATUS_TRANSITION_ADOPTED")?.details).toMatchObject({ applicant: "Stored Name" });
  });

  it("knows the approved applicant's own second application by the row's name and address", async () => {
    const own = makeDbApplication({ id: "itest-app-own", email: ROW.email, applicantName: ROW.applicantName });
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([own]);

    const result = await save("APPROVED");

    expect(result).toMatchObject({ success: true, ownDuplicates: [own.id] });
    expect(result).not.toHaveProperty("turnedDown", expect.anything());
  });

  it("leaves the row as written in this instance's copy", async () => {
    await save("REJECTED", "No garden.");

    expect(findServerApplicationById(ROW.id)).toMatchObject({
      status: "REJECTED",
      adminReviewNotes: "No garden.",
      applicantName: "Stored Name",
      email: "stored@example.test",
      homeVisitAt: "2026-12-01T10:00:00.000Z",
    });
  });
});

describe("the transaction of a decision", () => {
  it("makes the only read of the application", async () => {
    let readsBefore = -1;
    asTheNextTransactionStarts(double, () => {
      readsBefore = double.adoptionApplication.findUnique.mock.calls.length;
    });
    // Not in this instance's mirror, which is when the row used to be fetched beforehand.
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, id: "itest-app-cold" });

    const result = await atomicUpdateApplicationStatus("itest-app-cold", "REJECTED", undefined, TEST_ADMIN_ACTOR);

    expect(result.success).toBe(true);
    expect(readsBefore).toBe(0);
    expect(double.adoptionApplication.findUnique).toHaveBeenCalledTimes(1);
  });

  it("writes only where the status and the notes are still the ones it read", async () => {
    await save("REJECTED", "No garden.");

    expect(double.adoptionApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ROW.id, status: "UNDER_REVIEW", adminReviewNotes: "Stored note." } })
    );
  });

  it("locks the animal before it writes anything, when it approves", async () => {
    await save("APPROVED");

    expect(double.$queryRaw).toHaveBeenCalledTimes(1);
    const [sql, lockedId] = double.$queryRaw.mock.calls[0] as [TemplateStringsArray, string];
    expect(sql.join("?")).toBe('SELECT id FROM "pets" WHERE id = ? FOR NO KEY UPDATE');
    expect(lockedId).toBe(PET_ID);
    const [locked] = double.$queryRaw.mock.invocationCallOrder;
    expect(locked).toBeLessThan(double.adoptionApplication.updateMany.mock.invocationCallOrder[0]);
    expect(locked).toBeLessThan(double.pet.updateMany.mock.invocationCallOrder[0]);
  });

  it.each([
    ["turns the applicant down", ROW, "REJECTED"],
    ["saves an application already approved", { ...ROW, status: "APPROVED" as const }, "APPROVED"],
    ["approves an application with no animal", { ...ROW, petId: null }, "APPROVED"],
  ] as const)("locks no animal when it %s", async (_label, row, status) => {
    double.adoptionApplication.findUnique.mockResolvedValue(row);

    expect(await save(status)).toMatchObject({ success: true });
    expect(double.$queryRaw).not.toHaveBeenCalled();
  });

  it("says when the row is gone, though this instance still holds a copy", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue(null);

    expect(await save("REJECTED")).toEqual({ success: false, error: "Application not found", gone: true });
    expect(double.adoptionApplication.updateMany).not.toHaveBeenCalled();
    expect(getAuditLogs(100)).toEqual([]);
  });
});

describe("scheduling a meet and greet", () => {
  it("keeps the status the transaction read, so it cannot approve an application again", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "APPROVED" });
    // Another reviewer takes the approval back in the meantime.
    asTheNextTransactionStarts(double, () => double.adoptionApplication.findUnique.mockResolvedValue(ROW));

    expect(await scheduleApplicationInterview(MEETING)).toEqual({ success: true, status: "UNDER_REVIEW" });

    expect(double.adoptionApplication.updateMany).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "UNDER_REVIEW" }) })
    );
    expect(double.pet.updateMany).not.toHaveBeenCalled();
    expect(double.adoptionApplication.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it("writes the note and the interview columns in one guarded statement", async () => {
    expect(await scheduleApplicationInterview(MEETING)).toMatchObject({ success: true });

    expect(double.adoptionApplication.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: ROW.id, status: "UNDER_REVIEW", adminReviewNotes: "Stored note." },
      data: {
        status: "UNDER_REVIEW",
        adminReviewNotes: `Stored note.\n\n${MEETING_NOTE}`,
        interviewAt: new Date("2026-12-30T14:00:00.000Z"),
        interviewLocation: "Shelter",
        interviewMeetingType: "video_call",
        updatedAt: expect.any(Date),
      },
    });
    expect(double.adoptionApplication.update).not.toHaveBeenCalled();
    expect(findServerApplicationById(ROW.id)).toMatchObject({
      adminReviewNotes: `Stored note.\n\n${MEETING_NOTE}`,
      interviewAt: "2026-12-30T14:00:00.000Z",
      interviewLocation: "Shelter",
      interviewMeetingType: "video_call",
    });
  });

  it("audits and invites the applicant the row names, not this instance's older copy", async () => {
    await scheduleApplicationInterview(MEETING);

    expect(auditEntry("INTERVIEW_SCHEDULED")?.details).toMatchObject({
      petId: PET_ID,
      petName: "Nova",
      applicantName: "Stored Name",
    });
    expect(sendInterviewInvitationEmail).toHaveBeenCalledExactlyOnceWith(
      { id: ROW.id, petName: "Nova", applicantName: "Stored Name", email: "stored@example.test", phone: ROW.phone },
      expect.objectContaining({ interviewDate: "2026-12-30", interviewTime: "14:00" })
    );
  });

  it("does not start a transaction for a time it cannot read", async () => {
    expect(await scheduleApplicationInterview({ ...MEETING, interviewTime: "2pm" })).toEqual({
      success: false,
      error: "Meeting date and time could not be understood.",
    });
    expect(double.$transaction).not.toHaveBeenCalled();
    expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
  });
});
