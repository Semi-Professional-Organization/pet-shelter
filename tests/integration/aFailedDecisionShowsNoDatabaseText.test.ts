import { inspect } from "node:util";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getPrismaDouble, makeDbApplication, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

import { scheduleApplicationInterview, updateApplicationStatus } from "@/actions/applications";
import { APPLICATION_CHANGE_UNCONFIRMED_MESSAGE } from "@/lib/server/applicationRepository";

/**
 * Tier 3a: a status save the database refused tells staff a fixed message, never the error's own
 * text, which quotes the query's arguments: the review notes among them.
 *
 * The error is raised by the real client, which validates a query before it opens a connection, so
 * the text under test is Prisma's and not this file's idea of it.
 */
const NOTES = "Applicant disclosed a past eviction.";
// Its wording is checked in anUnconfirmedSaveSaysWhatWasSkipped.test.ts, and not repeated here.
const UNCONFIRMED = APPLICATION_CHANGE_UNCONFIRMED_MESSAGE;
// The start only: the action does not export this one, and the same file compares all of it.
const MEETING_UNCONFIRMED = /^We could not confirm that this meet and greet was saved\. /;

const UNDER_REVIEW = makeDbApplication({ id: "itest-refused", petId: null, status: "UNDER_REVIEW" });

const realClient = new PrismaClient({
  adapter: new PrismaPg({ connectionString: "postgresql://nobody:nothing@127.0.0.1:1/none" }),
});

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  double.adoptionApplication.findUnique.mockResolvedValue(UNDER_REVIEW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  await signInAs("COORDINATOR");
});

/** Makes the status write fail as Prisma fails it, quoting whatever the repository passed. */
function refuseTheWrite(): { raised: () => string } {
  let raised = "";
  double.adoptionApplication.updateMany.mockImplementation(async (args: { data: object }) => {
    try {
      return await realClient.adoptionApplication.updateMany({
        ...args,
        data: { ...args.data, status: "NOT_A_STATUS" as never },
      });
    } catch (err) {
      raised = (err as Error).message;
      throw err;
    }
  });
  return { raised: () => raised };
}

const save = (extra: Partial<Parameters<typeof updateApplicationStatus>[0]> = {}) =>
  updateApplicationStatus({
    id: UNDER_REVIEW.id,
    status: "REJECTED",
    adminReviewNotes: NOTES,
    seen: { status: "UNDER_REVIEW", adminReviewNotes: "" },
    ...extra,
  });

/** Everything logged while `run` ran, as the console prints it. */
async function logsOf<T>(run: () => Promise<T>): Promise<{ result: T; logged: string }> {
  const spies = (["error", "warn"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  try {
    const result = await run();
    return { result, logged: inspect(spies.flatMap((spy) => spy.mock.calls), { depth: 10 }) };
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
}

// Two paths: outside strict persistence the repository answers the failure itself; under it,
// `handlePersistenceError` rethrows and the action's catch does.
describe.each([
  { mode: "production's persistence", strict: "false" },
  { mode: "strict persistence", strict: "true" },
])("a decision the database refused, under $mode", ({ strict }) => {
  beforeEach(() => {
    vi.stubEnv("STRICT_PERSISTENCE", strict);
    // Never dialled: the client is doubled. It makes the database the authority, as in production.
    vi.stubEnv("DATABASE_URL", "postgresql://nobody:nothing@127.0.0.1:1/none");
  });

  it("answers with the fixed message, and logs what failed without the notes", async () => {
    const write = refuseTheWrite();

    const { result, logged } = await logsOf(() => save());

    expect(write.raised()).toContain(NOTES); // the error really did quote them
    expect(result).toEqual({ success: false, error: UNCONFIRMED });
    expect(logged).toContain("PrismaClientValidationError");
    expect(logged).not.toContain(NOTES);
  });

  it("still says why a transition was refused", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue({ ...UNDER_REVIEW, status: "APPROVED" });

    const { result, logged } = await logsOf(() => save({ seen: { status: "APPROVED", adminReviewNotes: "" } }));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/^Illegal status transition: Cannot change application from 'APPROVED' to 'REJECTED'/);
    // A refusal is an answer, not a database failure.
    expect(logged).toBe("[]");
  });

  it("still says when the application is gone", async () => {
    double.adoptionApplication.findUnique.mockResolvedValue(null);

    expect((await logsOf(() => save())).result).toEqual({
      success: false,
      error: "Application not found",
      gone: true,
    });
  });

  it("still says when another reviewer got there first", async () => {
    double.adoptionApplication.updateMany.mockResolvedValue({ count: 0 });

    expect(await save()).toEqual({
      success: false,
      error: expect.stringMatching(/^Someone else changed this application/),
      stored: { status: "UNDER_REVIEW", adminReviewNotes: "" },
    });
  });
});

describe("the other answers to a status save", () => {
  it("still says who may not do it", async () => {
    await signInAs("CONTENT_EDITOR");

    const { success, error } = await save();

    expect(success).toBe(false);
    expect(error).toMatch(/permission|not authorized/i);
  });

  it("says what is wrong with the input in words, not serialised issues", async () => {
    const { success, error } = await save({ applicantMessage: "x".repeat(2001) });

    expect(success).toBe(false);
    expect(error).toBe("The message to the applicant can be at most 2000 characters.");
  });

  it("covers scheduling a meet and greet in production's persistence, through the same write", async () => {
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://nobody:nothing@127.0.0.1:1/none");
    const write = refuseTheWrite();

    const { result } = await logsOf(() =>
      scheduleApplicationInterview({
        applicationId: UNDER_REVIEW.id,
        interviewDate: "2026-12-30",
        interviewTime: "14:00",
        location: "Shelter",
        coordinatorNotes: NOTES,
        seen: { status: "UNDER_REVIEW" },
      })
    );

    expect(write.raised()).toContain(NOTES);
    expect(result).toEqual({ success: false, error: expect.stringMatching(MEETING_UNCONFIRMED) });
    const answer = JSON.stringify(result);
    expect(answer).not.toContain(NOTES);
    expect(answer).not.toMatch(/prisma/i);
  });
});
