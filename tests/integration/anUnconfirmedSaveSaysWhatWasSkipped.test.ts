import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, makeDbApplication, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";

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

import { scheduleApplicationInterview, updateApplicationStatus } from "@/actions/applications";
import { sendApplicationStatusUpdateEmail, sendInterviewInvitationEmail } from "@/lib/email";

/**
 * Tier 3a: a save whose answer was lost says what did not follow it (#401).
 *
 * The connection can drop after Postgres committed and before the answer arrives. The reviewer was
 * told to check whether the change was saved, and nothing else, so one who found it saved had no
 * way to know that its audit entries and emails were never made. Each test here commits the
 * transaction's writes and then fails it, and checks both the text and that what the text says
 * was skipped really was.
 */
const DECISION_UNCONFIRMED =
  "We could not confirm that this change was saved. Before trying again, open the application in another tab and check its status and review notes. If the change is there, nothing that follows a save was done: the audit log has no entry for it, and no email went to the applicant or to any applicant an approval closed. Saving the same decision again sends an email only if you write a message to the applicant.";
const MEETING_UNCONFIRMED =
  "We could not confirm that this meet and greet was saved. Before trying again, open the application in another tab and check its review notes. If the meeting is there, nothing that follows a save was done: no invitation was sent, the audit log has no entry for it, and if the application already had a meeting, the applicant's tracking page still shows the earlier one. Scheduling it again does those steps and adds a second note for the same meeting.";

const PET_ID = "itest-pet-unconfirmed";
const ROW = makeDbApplication({ id: "itest-app-unconfirmed", status: "UNDER_REVIEW", petId: PET_ID });
const SIBLING = makeDbApplication({ id: "itest-app-unconfirmed-sibling", status: "SUBMITTED", petId: PET_ID });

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
  double.adoptionApplication.findUnique.mockResolvedValue(ROW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  double.pet.updateMany.mockResolvedValue({ count: 1 });
  double.adoptionApplication.updateManyAndReturn.mockResolvedValue([SIBLING]);
  await signInAs("COORDINATOR");
});

/** Runs the transaction's writes, then loses the connection before its answer comes back. */
function loseTheAnswer() {
  double.$transaction.mockImplementationOnce(async (run: (tx: PrismaDouble) => Promise<unknown>) => {
    await run(double);
    throw new Error("Connection terminated unexpectedly");
  });
}

/** Everything put off until after the response has had its turn. */
const afterTheResponse = () => new Promise((resolve) => setTimeout(resolve, 0));

const approve = () =>
  updateApplicationStatus({ id: ROW.id, status: "APPROVED", adminReviewNotes: "Home check passed.", notifyApplicant: true });

const schedule = () =>
  scheduleApplicationInterview({
    applicationId: ROW.id,
    interviewDate: "2026-12-30",
    interviewTime: "14:00",
    location: "Shelter",
    meetingType: "in_person",
    notifyApplicant: true,
  });

describe("an approval whose answer was lost", () => {
  it("tells the reviewer what was not done", async () => {
    loseTheAnswer();
    const silenced = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await approve();
    await afterTheResponse();
    silenced.mockRestore();

    expect(result).toEqual({ success: false, error: DECISION_UNCONFIRMED });
    // The save itself ran: this is the case the text is about.
    expect(double.adoptionApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) })
    );
    expect(double.auditLog.create).not.toHaveBeenCalled();
    expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
  });

  it("names steps a confirmed approval does take", async () => {
    const result = await approve();
    await afterTheResponse();

    expect(result.success).toBe(true);
    expect(double.auditLog.create).toHaveBeenCalled();
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: ROW.id }),
      "APPROVED",
      undefined
    );
  });
});

describe("a meet and greet whose answer was lost", () => {
  it("tells the reviewer what was not done", async () => {
    loseTheAnswer();
    const silenced = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await schedule();
    await afterTheResponse();
    silenced.mockRestore();

    expect(result).toEqual({ success: false, error: MEETING_UNCONFIRMED });
    expect(double.adoptionApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ adminReviewNotes: expect.stringContaining("[Meet & Greet Scheduled:") }),
      })
    );
    // The interview columns the tracking page prefers, the invitation and the audit entry.
    expect(double.adoptionApplication.update).not.toHaveBeenCalled();
    expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
    expect(double.auditLog.create).not.toHaveBeenCalled();
  });

  it("names steps a confirmed meet and greet does take", async () => {
    const result = await schedule();
    await afterTheResponse();

    expect(result).toEqual({ success: true, status: "UNDER_REVIEW" });
    expect(double.adoptionApplication.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ interviewLocation: "Shelter" }) })
    );
    expect(sendInterviewInvitationEmail).toHaveBeenCalled();
    expect(double.auditLog.create).toHaveBeenCalled();
  });

  it("still gives a refusal its own words", async () => {
    double.adoptionApplication.updateMany.mockResolvedValue({ count: 0 });

    expect(await schedule()).toEqual({
      success: false,
      error: "Application was modified concurrently; reload and retry",
    });
  });
});
