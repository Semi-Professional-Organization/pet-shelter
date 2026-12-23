import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import {
  asTheNextTransactionStarts,
  getPrismaDouble,
  makeDbApplication,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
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
 * The email goes to the row the save's own transaction read (#380), so there is no skipped email
 * to retry.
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

/** Any read outside the transaction fails, and the mirror lacks the row; the transaction reads it. */
function onlyTheTransactionCanRead(row: typeof ROW) {
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  vi.stubEnv("DATABASE_URL", "postgresql://double.invalid/never-dialled");
  double.adoptionApplication.findUnique.mockRejectedValue(new Error("connection reset"));
  asTheNextTransactionStarts(double, () => double.adoptionApplication.findUnique.mockResolvedValue(row));
}

const save = (extra: Partial<Parameters<typeof updateApplicationStatus>[0]> = {}) =>
  updateApplicationStatus({
    id: ROW.id,
    status: "APPROVED",
    adminReviewNotes: "Collected the carrier.",
    notifyApplicant: true,
    seen: { status: "APPROVED", adminReviewNotes: "" },
    ...extra,
  });

/** For a save from a page that still showed the application under review. */
const SEEN_UNDER_REVIEW = { status: "UNDER_REVIEW" as const, adminReviewNotes: "" };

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

  it("says no email was due when only the transaction could read the application", async () => {
    onlyTheTransactionCanRead(ROW);
    expect(await save()).toEqual({ success: true, nothingToEmail: true });
  });

  it("compares with the status the transaction read, not the read before it", async () => {
    // Another reviewer approved it, and emailed the applicant, before the transaction read it.
    double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "UNDER_REVIEW" });
    asTheNextTransactionStarts(double, () => double.adoptionApplication.findUnique.mockResolvedValue(ROW));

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

  it("emails an unchanged status to an applicant still owed the email about it", async () => {
    expect(await save({ emailOwed: true })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id }),
      "APPROVED",
      undefined
    );
  });

  it("emails a status an earlier read already showed, when the transaction changed it", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue(ROW);
    asTheNextTransactionStarts(double, () =>
      double.adoptionApplication.findUnique.mockResolvedValue({ ...ROW, status: "UNDER_REVIEW" })
    );

    expect(await save({ seen: SEEN_UNDER_REVIEW })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledTimes(1);
  });
});

describe("a decision whose application only the transaction could read (#380)", () => {
  it.each([
    ["with no message", undefined],
    ["with a message", "Welcome!"],
  ])("is emailed %s from the row the save wrote, with no warning", async (_label, applicantMessage) => {
    onlyTheTransactionCanRead({ ...ROW, status: "UNDER_REVIEW" });

    expect(await save({ applicantMessage, seen: SEEN_UNDER_REVIEW })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: ROW.id,
        email: ROW.email,
        applicantName: ROW.applicantName,
        petName: ROW.petName,
      }),
      "APPROVED",
      applicantMessage
    );
  });

  it("writes to the address the database holds, not this instance's older copy", async () => {
    // `app-001` is a fixture, so this instance's mirror holds it with the fixture's address. The
    // database's row was corrected since. The first version of #380 emailed the mirror's copy.
    const corrected = makeDbApplication({
      id: "app-001",
      status: "UNDER_REVIEW",
      petId: null,
      email: "corrected@db.test",
      applicantName: "Corrected Name",
    });
    double.adoptionApplication.findUnique.mockResolvedValue(corrected);

    expect(await save({ id: "app-001", status: "REJECTED", seen: SEEN_UNDER_REVIEW })).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "app-001", email: "corrected@db.test", applicantName: "Corrected Name" }),
      "REJECTED",
      undefined
    );
  });

  it("hands the email no review notes", async () => {
    onlyTheTransactionCanRead({ ...ROW, status: "UNDER_REVIEW" });

    await save({ seen: SEEN_UNDER_REVIEW });

    const [application] = vi.mocked(sendApplicationStatusUpdateEmail).mock.calls[0];
    expect(Object.keys(application).sort()).toEqual(["applicantName", "email", "id", "petName", "phone"]);
  });
});
