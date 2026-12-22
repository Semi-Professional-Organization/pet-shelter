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

import { updateApplicationStatus } from "@/actions/applications";
import { sendApplicationStatusUpdateEmail } from "@/lib/email";

/**
 * Tier 3a: a decision email needs something to tell the applicant (#361).
 *
 * The email went out on every save with the box ticked, which it is by default, so an internal
 * note added to an application approved last month sent "Application Approved!" a second time.
 * The exception is a decision whose email was skipped (#376): its status is already stored, so
 * the retry changes nothing and must still send.
 */
const ROW = makeDbApplication({ id: "itest-app-unchanged", status: "APPROVED", petId: null });

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.mocked(sendApplicationStatusUpdateEmail).mockClear();
  double.adoptionApplication.findUnique.mockResolvedValue(ROW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  await signInAs("COORDINATOR");
});

/** The action's own read fails and serves the mirror, which lacks the row; the transaction reads it. */
function firstReadFails() {
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  vi.stubEnv("DATABASE_URL", "postgresql://double.invalid/never-dialled");
  double.adoptionApplication.findUnique.mockRejectedValueOnce(new Error("connection reset"));
}

const save = (extra: Partial<Parameters<typeof updateApplicationStatus>[0]> = {}) =>
  updateApplicationStatus({
    id: ROW.id,
    status: "APPROVED",
    adminReviewNotes: "Collected the carrier.",
    notifyApplicant: true,
    ...extra,
  });

describe("a save that changes neither the status nor the message", () => {
  it("saves the note, emails nobody and says so", async () => {
    expect(await save()).toEqual({ success: true, nothingToEmail: true });

    expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
    expect(double.adoptionApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ adminReviewNotes: "Collected the carrier." }) })
    );
  });

  it("treats a message of only spaces as no message", async () => {
    expect(await save({ applicantMessage: "   " })).toEqual({ success: true, nothingToEmail: true });
    expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
  });

  it("does not report a missing email when none was asked for", async () => {
    expect(await save({ notifyApplicant: false })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
  });

  it("raises no skipped-email warning when the application could not be read: none was due", async () => {
    firstReadFails();
    expect(await save()).toEqual({ success: true, nothingToEmail: true });
  });

  it("compares with the status the transaction read, not the action's earlier read", async () => {
    // Another reviewer approved it, and emailed the applicant, between the two reads.
    double.adoptionApplication.findUnique.mockResolvedValueOnce({ ...ROW, status: "UNDER_REVIEW" });

    expect(await save()).toEqual({ success: true, nothingToEmail: true });
    expect(sendApplicationStatusUpdateEmail).not.toHaveBeenCalled();
  });
});

describe("a save with something to tell the applicant", () => {
  it("emails a message on an unchanged status", async () => {
    expect(await save({ applicantMessage: "Collection is at 10am." })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id }),
      "APPROVED",
      "Collection is at 10am."
    );
  });

  it("emails a status the action's earlier read already showed, when the transaction changed it", async () => {
    double.adoptionApplication.findUnique
      .mockResolvedValueOnce(ROW)
      .mockResolvedValue({ ...ROW, status: "UNDER_REVIEW" });

    expect(await save()).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledTimes(1);
  });
});

describe("the retry of a decision whose email was skipped (#376)", () => {
  it.each([
    ["with no message", undefined],
    ["with a message", "Welcome!"],
  ])("sends the email %s, though the status is already stored", async (_label, applicantMessage) => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "UNDER_REVIEW" });
    firstReadFails();
    expect(await save({ applicantMessage })).toEqual({
      success: true,
      warning: expect.stringMatching(/applicant was not emailed/),
    });

    double.adoptionApplication.findUnique.mockResolvedValue(ROW);
    expect(await save({ applicantMessage, emailOwed: true })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id }),
      "APPROVED",
      applicantMessage
    );
  });

  it("warns again when the retry cannot read the application either", async () => {
    firstReadFails();
    expect(await save({ emailOwed: true })).toEqual({
      success: true,
      warning: expect.stringMatching(/applicant was not emailed/),
    });
  });
});
