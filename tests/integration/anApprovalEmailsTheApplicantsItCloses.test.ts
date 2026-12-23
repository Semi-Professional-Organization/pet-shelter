import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, makeDbApplication, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

vi.mock("@/lib/email", () => ({
  sendApplicationConfirmationEmail: vi.fn(),
  sendStaffApplicationAlert: vi.fn(),
  sendApplicationStatusUpdateEmail: vi.fn(),
  sendInterviewInvitationEmail: vi.fn(),
}));

// Holds the work instead of running it, so a send the reviewer would wait for is seen.
const scheduled = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => Promise<unknown>) => void scheduled.push(work),
}));

import { updateApplicationStatus } from "@/actions/applications";
import { sendApplicationStatusUpdateEmail } from "@/lib/email";

/**
 * Tier 3a: an approval emails the applicants whose applications it closes (#387).
 *
 * Approving one application rejects the animal's other open ones, and only the approved applicant
 * was written to. Nobody told the others, and nobody told the reviewer.
 */
const row = (id: string, overrides: Parameters<typeof makeDbApplication>[0] = {}) =>
  makeDbApplication({
    id,
    petId: "itest-pet",
    petName: "Milo",
    applicantName: `Applicant ${id}`,
    email: `${id}@example.test`,
    status: "UNDER_REVIEW",
    ...overrides,
  });

const APPROVED = row("itest-approved", { applicantName: "Winning Wendy" });
const FIRST = row("itest-first", { adminReviewNotes: "Landlord sounded evasive." });
const SECOND = row("itest-second");

const send = vi.mocked(sendApplicationStatusUpdateEmail);
let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  scheduled.length = 0;
  send.mockReset().mockResolvedValue({ success: true });
  double.adoptionApplication.findUnique.mockResolvedValue(APPROVED);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  double.pet.updateMany.mockResolvedValue({ count: 1 });
  double.adoptionApplication.updateManyAndReturn.mockResolvedValue([FIRST, SECOND]);
  await signInAs("COORDINATOR");
});

const approve = (extra: Partial<Parameters<typeof updateApplicationStatus>[0]> = {}) =>
  updateApplicationStatus({ id: APPROVED.id, status: "APPROVED", adminReviewNotes: "Best match.", ...extra });

/** Runs what the action scheduled, letting any wait between two sends pass at once. */
async function runScheduled() {
  vi.useFakeTimers();
  try {
    const done = Promise.all(scheduled.map((work) => work()));
    await vi.runAllTimersAsync();
    await done;
  } finally {
    vi.useRealTimers();
  }
}

const rejections = () => send.mock.calls.filter(([, status]) => status === "REJECTED");
const names = (...rows: Array<{ id: string; applicantName: string }>) =>
  rows.map(({ id, applicantName }) => ({ id, applicantName }));

describe("an approval that closes other applications", () => {
  it("emails each closed applicant the rejection after the response, and names them to the reviewer", async () => {
    expect(await approve()).toEqual({
      success: true,
      closed: { applicants: names(FIRST, SECOND), emailed: true },
    });
    expect(send).not.toHaveBeenCalled();

    await runScheduled();
    expect(rejections().map(([app]) => app.email)).toEqual([FIRST.email, SECOND.email]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ id: APPROVED.id }), "APPROVED", undefined);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("gives them neither the approved applicant's message or name, nor any review note", async () => {
    await approve({ applicantMessage: "Collect Milo on Saturday." });
    await runScheduled();

    expect(rejections()).toHaveLength(2);
    expect(JSON.stringify(rejections())).not.toMatch(/Collect Milo|Winning Wendy|Best match|evasive|Automatically closed/);
  });

  it("emails none of them when the box is unticked, and says so", async () => {
    expect(await approve({ notifyApplicant: false })).toEqual({
      success: true,
      closed: { applicants: names(FIRST, SECOND), emailed: false },
    });
    await runScheduled();
    expect(send).not.toHaveBeenCalled();
  });

  it("still emails the others when one send throws or never answers", async () => {
    const third = row("itest-third");
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([FIRST, SECOND, third]);
    send.mockImplementation((app) => {
      if (app.id === FIRST.id) return Promise.reject(new Error("template failed"));
      if (app.id === SECOND.id) return new Promise(() => {});
      return Promise.resolve({ success: true });
    });

    expect(await approve()).toMatchObject({ success: true });
    vi.useFakeTimers();
    void Promise.allSettled(scheduled.map((work) => work()));
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect(rejections().map(([app]) => app.id)).toEqual([FIRST.id, SECOND.id, third.id]);
  });

  it("does not send the approved applicant a rejection for a second application of their own", async () => {
    const own = row("itest-own-duplicate", { email: ` ${APPROVED.email.toUpperCase()}` });
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([own, SECOND]);

    expect(await approve()).toEqual({
      success: true,
      closed: { applicants: names(SECOND), emailed: true },
    });
    await runScheduled();
    expect(rejections().map(([app]) => app.id)).toEqual([SECOND.id]);
  });

  it("emails them even when the approved application could not be read for its own email", async () => {
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://double.invalid/never-dialled");
    double.adoptionApplication.findUnique.mockRejectedValueOnce(new Error("connection reset"));

    expect(await approve()).toEqual({
      success: true,
      warning: expect.stringMatching(/applicant was not emailed/),
      closed: { applicants: names(FIRST, SECOND), emailed: true },
    });
    await runScheduled();
    expect(rejections()).toHaveLength(2);
  });
});

describe("a save that closes nothing", () => {
  it("reports nobody when the approval found no other open application", async () => {
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([]);
    expect(await approve()).toEqual({ success: true });
  });

  it("emails nobody when the approval was refused", async () => {
    double.$transaction.mockRejectedValueOnce(new Error("could not serialize access"));
    expect(await approve()).toMatchObject({ success: false });
    expect(scheduled).toHaveLength(0);
  });
});
