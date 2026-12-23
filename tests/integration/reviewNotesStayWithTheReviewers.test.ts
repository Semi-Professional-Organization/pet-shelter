import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import {
  asTheNextTransactionStarts,
  getPrismaDouble,
  makeDbApplication,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";
import type { AdoptionApplication } from "@prisma/client";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

// The decision email is what is under test: the double records what it was handed, and no mail
// leaves the test.
vi.mock("@/lib/email", () => ({
  sendApplicationConfirmationEmail: vi.fn().mockResolvedValue(undefined),
  sendStaffApplicationAlert: vi.fn().mockResolvedValue(undefined),
  sendApplicationStatusUpdateEmail: vi.fn().mockResolvedValue(undefined),
  sendInterviewInvitationEmail: vi.fn().mockResolvedValue(undefined),
}));

import { lookupApplicationStatusAction, updateApplicationStatus } from "@/actions/applications";
import { sendApplicationStatusUpdateEmail } from "@/lib/email";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { findServerApplicationById } from "@/lib/server/applicationRepository";

/**
 * Tier 3a: a reviewer's notes on an application stay with the reviewers.
 *
 * The owner's decision on PR #334, 2026-12-18. Two routes carried `adminReviewNotes` to the
 * applicant: the decision email, which sent the review dialog's notes box (pre-filled from the
 * stored notes) whenever "notify" was ticked, and the public tracking lookup, whose `publicNotes`
 * held the notes until a meet and greet was written into them. The email now carries only a
 * message written for the applicant, which is not stored on the application; the lookup carries no notes at all.
 *
 * The email cases and the first lookup case fail against `src/actions/applications.ts` as it
 * stood on 2026-12-18 (`2657de5a`). The meeting cases hold the lookup to the date, time, format
 * and place of a meeting recorded only in the notes, and fail against it as of 2026-12-22.
 */
let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(() => {
  resetPrismaDouble(double);
  vi.mocked(sendApplicationStatusUpdateEmail).mockClear();
});

const REVIEW_NOTES = "Landlord sounded hesitant";

const ROW = makeDbApplication({
  id: "itest-app-review-notes",
  referenceCode: "HFS-APP-202612-R7NW",
  email: "applicant@example.test",
  status: "SUBMITTED",
  adminReviewNotes: REVIEW_NOTES,
  petId: null,
});

/** The database holds `row`, for the single-row read, the lookup and the conditional write. */
function databaseHolds(row: AdoptionApplication) {
  double.adoptionApplication.findUnique.mockImplementation(async (args?: { where?: { id?: string } }) =>
    args?.where?.id === row.id ? row : null
  );
  double.adoptionApplication.findFirst.mockImplementation(
    async (args?: { where?: { OR?: Array<{ id?: unknown; referenceCode?: unknown }> } }) =>
      args?.where?.OR?.some((clause) => clause.id === row.id || clause.referenceCode === row.referenceCode)
        ? row
        : null
  );
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
}

/**
 * Saves a decision as the review dialog does: the notes box, pre-filled from the stored notes,
 * goes with it, and the applicant is to be told. Answers with what the decision email was handed
 * as its applicant-facing text, its third argument.
 */
async function decide(extra: { applicantMessage?: string } = {}): Promise<unknown> {
  databaseHolds(ROW);
  await signInAs("COORDINATOR");

  const result = await updateApplicationStatus({
    id: ROW.id,
    status: "UNDER_REVIEW",
    adminReviewNotes: REVIEW_NOTES,
    notifyApplicant: true,
    seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    ...extra,
  });

  expect(result).toEqual({ success: true });
  expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledTimes(1);
  return vi.mocked(sendApplicationStatusUpdateEmail).mock.calls[0][2];
}

describe("the decision email", () => {
  it("does not carry the review notes saved with the decision", async () => {
    const sent = await decide();

    expect(String(sent ?? "")).not.toContain(REVIEW_NOTES);
  });

  it("carries exactly the message written for the applicant", async () => {
    const sent = await decide({ applicantMessage: "See you on Saturday" });

    expect(sent).toBe("See you on Saturday");
  });

  it.each([
    ["no message", {}],
    ["a message of only spaces", { applicantMessage: "   " }],
  ])("carries no message when the reviewer wrote %s", async (_label, extra) => {
    const sent = await decide(extra);

    expect(sent).toBeUndefined();
  });
});

/**
 * The owner's decision of 2026-12-23: a copy of the message is kept, in the decision's audit entry,
 * so staff can see what an applicant was told and resend it if the email failed.
 */
describe("the kept copy of the message to the applicant", () => {
  const decisionEntry = () => getAuditLogs(50).find((log) => log.action === "APPLICATION_STATUS_UNDER_REVIEW");

  it("is in the decision's audit entry, beside the review notes and apart from them", async () => {
    await decide({ applicantMessage: "See you on Saturday" });

    expect(decisionEntry()?.details).toMatchObject({
      notes: REVIEW_NOTES,
      applicantMessage: "See you on Saturday",
    });
  });

  /** Any read outside the transaction fails, and the mirror lacks the row; the transaction reads it. */
  function onlyTheTransactionCanRead() {
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://double.invalid/never-dialled");
    databaseHolds(ROW);
    double.adoptionApplication.findUnique.mockRejectedValue(new Error("connection reset"));
    asTheNextTransactionStarts(double, () => databaseHolds(ROW));
  }

  it("is kept, and emailed, when the application could not be read before the save", async () => {
    onlyTheTransactionCanRead();
    await signInAs("COORDINATOR");

    const result = await updateApplicationStatus({
      id: ROW.id,
      status: "UNDER_REVIEW",
      notifyApplicant: true,
      applicantMessage: "See you on Saturday",
      seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    });

    // Saved, and emailed from the row the save wrote (#380), with the message and not the notes.
    expect(result).toEqual({ success: true });
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id, email: ROW.email }),
      "UNDER_REVIEW",
      "See you on Saturday"
    );
    expect(decisionEntry()?.details?.applicantMessage).toBe("See you on Saturday");
  });

  it("raises no warning over an unread application when no email was asked for", async () => {
    onlyTheTransactionCanRead();
    await signInAs("COORDINATOR");

    const result = await updateApplicationStatus({
      id: ROW.id,
      status: "UNDER_REVIEW",
      notifyApplicant: false,
      seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    });

    expect(result).toEqual({ success: true });
  });

  /**
   * jsonb holds neither a NUL nor half of a surrogate pair, which is what the box's length limit can
   * leave of an emoji. Either would fail the audit insert after the decision has committed, losing
   * the record of who made it (review round 2 of #365).
   */
  it("loses the characters the audit row cannot hold, and no others", async () => {
    const sent = await decide({ applicantMessage: `Hi${String.fromCharCode(0)} 🐾 all${"🐾"[0]}` });

    expect(decisionEntry()?.details?.applicantMessage).toBe("Hi 🐾 all");
    expect(sent).toBe("Hi 🐾 all");
  });

  it("is not lost to the same characters in the review notes, which share its row", async () => {
    databaseHolds(ROW);
    await signInAs("COORDINATOR");

    await updateApplicationStatus({
      id: ROW.id,
      status: "UNDER_REVIEW",
      adminReviewNotes: `Called${"🐾"[0]}`,
      applicantMessage: `${String.fromCharCode(0)} See you ${String.fromCharCode(0)}`,
      seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    });

    expect(decisionEntry()?.details).toMatchObject({ notes: "Called", applicantMessage: "See you" });
  });

  it("is not kept when no email was to be sent, since the applicant was told nothing", async () => {
    databaseHolds(ROW);
    await signInAs("COORDINATOR");

    await updateApplicationStatus({
      id: ROW.id,
      status: "UNDER_REVIEW",
      notifyApplicant: false,
      applicantMessage: "See you on Saturday",
      seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    });

    expect(decisionEntry()).toBeDefined();
    expect(decisionEntry()?.details?.applicantMessage).toBeUndefined();
  });

  it("never reaches the application, so the tracking lookup cannot show it", async () => {
    await decide({ applicantMessage: "See you on Saturday" });

    expect(JSON.stringify(double.adoptionApplication.updateMany.mock.calls)).not.toContain("See you on Saturday");
    expect(JSON.stringify(findServerApplicationById(ROW.id))).not.toContain("See you on Saturday");
    const lookup = await lookupApplicationStatusAction({ referenceId: ROW.referenceCode!, email: ROW.email });
    expect(lookup.success).toBe(true);
    expect(JSON.stringify(lookup)).not.toContain("See you on Saturday");
  });
});

describe("the tracking lookup", () => {
  it("tells the applicant nothing of the review notes", async () => {
    databaseHolds(ROW);

    const result = await lookupApplicationStatusAction({ referenceId: ROW.referenceCode!, email: ROW.email });

    expect(result).toMatchObject({ success: true, data: { id: ROW.id } });
    expect(JSON.stringify(result)).not.toContain(REVIEW_NOTES);
  });

  it("tells the applicant when and where a meeting kept only in the notes is, and none of its other text", async () => {
    // A legacy row, with its meeting in the notes only, after what reviewers wrote. The
    // instructions belong to the invitation email; nothing on the stored line says who wrote its
    // tail.
    databaseHolds({
      ...ROW,
      status: "UNDER_REVIEW",
      adminReviewNotes:
        `${REVIEW_NOTES}\n\n` +
        "[Meet & Greet Scheduled: 2026-11-02 at 14:00 (In-Person Visit) - Location: Shelter] Bring the resident dog.",
    });

    const result = await lookupApplicationStatusAction({ referenceId: ROW.referenceCode!, email: ROW.email });

    expect(result.data?.interviewDetails).toEqual({
      interviewDate: "2026-11-02",
      interviewTime: "14:00",
      meetingType: "in_person",
      location: "Shelter",
    });
    expect(JSON.stringify(result)).not.toContain(REVIEW_NOTES);
  });

  /**
   * The review dialog's internal notes box is pre-filled with the meeting line last, so a
   * reviewer typing at its end without a line break writes onto that line, and the applicant was
   * shown it (review round 9 of #334). In the second case the edit took the closing bracket
   * with it, and the location ran on to the next bracket, lines below.
   */
  it.each([
    ["typed onto the meeting's own line", `Shelter] Bring ID - ${REVIEW_NOTES}`],
    ["below a meeting line that lost its bracket", `Shelter\n\n${REVIEW_NOTES} [call back]`],
  ])("does not show the applicant a note %s", async (_label, rest) => {
    databaseHolds({
      ...ROW,
      status: "UNDER_REVIEW",
      adminReviewNotes: `[Meet & Greet Scheduled: 2026-12-20 at 10:00 (In-Person Visit) - Location: ${rest}`,
    });

    const result = await lookupApplicationStatusAction({ referenceId: ROW.referenceCode!, email: ROW.email });

    expect(result.success).toBe(true);
    expect(JSON.stringify(result)).not.toContain(REVIEW_NOTES);
  });

  /**
   * A meeting scheduled with no instructions, and a reviewer's note written under it later. The
   * legacy reader took the instructions as everything after the meeting's closing bracket, and
   * its `\s*` crossed the line break, so the note below became the applicant's "Coordinator
   * Note" (review round 8 of #334).
   */
  it("does not show the applicant a note on a line below the meeting", async () => {
    databaseHolds({
      ...ROW,
      status: "UNDER_REVIEW",
      adminReviewNotes:
        "[Meet & Greet Scheduled: 2026-12-20 at 10:00 (In-Person Visit) - Location: Shelter]\n\n" +
        REVIEW_NOTES,
    });

    const result = await lookupApplicationStatusAction({ referenceId: ROW.referenceCode!, email: ROW.email });

    expect(result.data?.interviewDetails).toMatchObject({ interviewDate: "2026-12-20", location: "Shelter" });
    expect(JSON.stringify(result)).not.toContain(REVIEW_NOTES);
  });
});
