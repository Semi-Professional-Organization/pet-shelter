import { existsSync } from "node:fs";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockRequestHeaders } from "../setup/nextMocks";
import { wireTransaction } from "./support/prismaDouble";

const db = vi.hoisted(() => ({
  volunteerApplication: { create: vi.fn(), deleteMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({
  prisma: db,
  default: db,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

// Holds the work instead of running it, so work done before the answer is seen.
const scheduled = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => Promise<unknown>) => void scheduled.push(work),
}));

import { submitVolunteerApplicationAction } from "@/actions/volunteers";
import { GET as deleteExpired } from "@/app/api/cron/expired-volunteer-applications/route";
import { getAuditLogs } from "@/lib/domain/auditLog";
import type { VolunteerApplicationInput } from "@/lib/validations/volunteer";
import { crons } from "../../vercel.json";

/**
 * The volunteer form's server half (#263): stored and emailed, or an error the applicant sees.
 * The real repository, limiter and email builder run. Prisma, `fetch` and the after-response
 * scheduler are doubled.
 */
const VALID: VolunteerApplicationInput = {
  name: "Aisyah Rahman",
  email: "aisyah@example.test",
  phone: "012-345 6789",
  helpTypes: ["shifts"],
  availableDays: ["sat", "sun"],
  notes: "Mornings suit me best",
  consent: true,
};

const submit = (change: Record<string, unknown> = {}) =>
  submitVolunteerApplicationAction({ ...VALID, ...change } as VolunteerApplicationInput);

beforeEach(() => {
  scheduled.length = 0;
  // Above the chance at which the limiter also schedules its own sweep of old rows.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  db.volunteerApplication.create
    .mockReset()
    .mockImplementation(async ({ data }) => ({ id: "vol-1", createdAt: new Date(), ...data }));
  db.volunteerApplication.deleteMany.mockReset().mockResolvedValue({ count: 0 });
  db.auditLog.create.mockReset().mockResolvedValue({});
  // The shared budgets: the read finds nothing spent, and the upsert counts a first hit.
  db.$queryRaw
    .mockReset()
    .mockImplementation(async (sql: TemplateStringsArray) =>
      sql.join("?").includes("INSERT") ? [{ count: 1, retryAfterSeconds: 60 }] : []
    );
  db.$executeRaw.mockReset().mockResolvedValue(1);
  db.$transaction.mockReset();
  wireTransaction(db);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a valid volunteer application", () => {
  it("is stored once, tidied, with the server's own time of consent", async () => {
    const before = Date.now();
    const result = await submit({
      name: "  Aisyah\n Rahman ",
      email: " Aisyah@Example.test ",
      helpTypes: ["projects", "shifts", "projects"],
      availableDays: ["sun", "sat", "sun"],
      consentedAt: "1999-01-01T00:00:00.000Z",
      id: "chosen-by-caller",
    });

    expect(result).toStrictEqual({ success: true });
    expect(db.volunteerApplication.create).toHaveBeenCalledOnce();
    const { data } = db.volunteerApplication.create.mock.calls[0][0];
    expect(data).toStrictEqual({
      name: "Aisyah Rahman",
      email: "aisyah@example.test",
      phone: "012-345 6789",
      helpTypes: ["shifts", "projects"],
      availableDays: ["sat", "sun"],
      notes: "Mornings suit me best",
      consentedAt: expect.any(Date),
    });
    expect(data.consentedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it.each([
    ["left out", undefined],
    ["blank", "  "],
  ])("needs no days for a project day, and stores a note that is %s as null", async (_label, notes) => {
    const result = await submit({ helpTypes: ["projects"], availableDays: undefined, notes });

    expect(result).toStrictEqual({ success: true });
    expect(db.volunteerApplication.create.mock.calls[0][0].data).toMatchObject({
      helpTypes: ["projects"],
      availableDays: [],
      notes: null,
    });
  });

  it.each(["(+60) 12-345 6789", "012\u2013345 6789", "012/345 6789", "03-7876 5432 ext 12"])(
    "takes a phone number written as %s",
    async (phone) => {
      expect(await submit({ phone })).toStrictEqual({ success: true });
      expect(db.volunteerApplication.create.mock.calls[0][0].data.phone).toBe(phone);
    }
  );

  it("drops NUL and the marks that turn text round", async () => {
    await submit({ name: "Aisyah\0 \u202ERahman", notes: "One\u2028two" });
    expect(db.volunteerApplication.create.mock.calls[0][0].data).toMatchObject({
      name: "Aisyah Rahman",
      notes: "One two",
    });
  });

  it("keeps the joiners some scripts spell names with", async () => {
    const name = "\u0DC1\u0DCA\u200D\u0DBB\u0DD3";
    expect(await submit({ name })).toStrictEqual({ success: true });
    expect(db.volunteerApplication.create.mock.calls[0][0].data.name).toBe(name);
  });
});

describe("what runs after the answer", () => {
  const sent = vi.fn();
  beforeEach(() => {
    sent.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: "re-1" }), { status: 200 }));
    vi.stubEnv("RESEND_API_KEY", "re_test_key_not_real");
    vi.stubGlobal("fetch", sent);
  });

  it("tells the staff inbox that an application waits, and nothing the applicant typed", async () => {
    await submit();
    expect(sent).not.toHaveBeenCalled();

    for (const work of scheduled) await work();

    expect(sent).toHaveBeenCalledOnce();
    const { body } = sent.mock.calls[0][1];
    const mail = JSON.parse(body);
    expect(mail.to).toEqual(["applications@hopeforstrays.org"]);
    expect(mail.subject).toContain("vol-1");
    for (const half of [mail.text, mail.html]) expect(half).toContain("/admin/volunteers");
    expect(body).not.toMatch(/aisyah|012-345|mornings/i);
  });

  it("records an email that failed, without the applicant's details", async () => {
    sent.mockRejectedValue(new Error("Network connection reset"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await submit()).toStrictEqual({ success: true });
    for (const work of scheduled) await work();

    expect(sent).toHaveBeenCalledOnce();
    const entry = getAuditLogs(10).find((row) => row.action === "EMAIL_FAILED");
    expect(entry).toMatchObject({ entity: "VolunteerApplication", entityId: "vol-1" });
    expect(JSON.stringify(entry)).not.toMatch(/aisyah|012-345/i);
  });
});

describe("the daily deletion", () => {
  it("deletes what arrived more than 31 days ago, and only that", async () => {
    vi.useFakeTimers({ now: new Date("2027-03-31T04:00:00.000Z"), toFake: ["Date"] });

    const response = await deleteExpired();

    expect(response.status).toBe(204);
    expect(db.volunteerApplication.deleteMany.mock.calls).toEqual([
      [{ where: { createdAt: { lt: new Date("2027-02-28T04:00:00.000Z") } } }],
    ]);
  });

  it("does not report success when the database fails", async () => {
    db.volunteerApplication.deleteMany.mockRejectedValue(new Error("connection refused"));
    await expect(deleteExpired()).rejects.toThrow("connection refused");
  });

  // A wrong path would answer 404 every night, and the free plan refuses to deploy anything more
  // frequent than once a day.
  it("is scheduled once a day at a route that exists, and so is every other daily job", () => {
    expect(crons.map(({ path }) => path).sort()).toEqual([
      "/api/cron/expired-access-requests",
      "/api/cron/expired-volunteer-applications",
    ]);
    for (const { path, schedule } of crons) {
      expect(schedule).toMatch(/^\d+ \d+ \* \* \*$/);
      expect(existsSync(`src/app${path}/route.ts`), path).toBe(true);
    }
  });
});

describe("a database that cannot store it", () => {
  it.each([
    ["is down", "postgresql://127.0.0.1:1/nothing"],
    ["is not configured", ""],
  ])("refuses, emails nobody and prints no details when it %s", async (_label, url) => {
    vi.stubEnv("DATABASE_URL", url);
    // As in production. The suite's strict mode would also stop a fallback to memory.
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.volunteerApplication.create.mockRejectedValue(
      new Error('Failing row contains (vol-1, "Aisyah Rahman", aisyah@example.test)')
    );

    const result = await submit();

    expect(result).toStrictEqual({
      success: false,
      error: expect.stringContaining("could not confirm that your application was saved"),
    });
    expect(scheduled).toHaveLength(0);
    expect(logged).toHaveBeenCalled();
    // `inspect`, because JSON leaves out an Error's message.
    expect(inspect([result, logged.mock.calls], { depth: null })).not.toMatch(/aisyah/i);
  });
});

describe("an application that is refused before it is stored", () => {
  it.each<[string, Record<string, unknown>, RegExp]>([
    ["without consent", { consent: false }, /consent/i],
    ["with consent that is only truthy", { consent: "true" }, /consent/i],
    ["with consent left out", { consent: undefined }, /consent/i],
    ["with no name", { name: " \n " }, /name/i],
    ["with a name nobody can see", { name: "\u200B\u200B" }, /name/i],
    ["with a name past the limit", { name: "x".repeat(101) }, /100/],
    ["with a bad email", { email: "aisyah@" }, /email/i],
    ["with an email past the limit", { email: `${"x".repeat(60)}@${"y".repeat(60)}.${"z".repeat(60)}.${"w".repeat(60)}.example.test` }, /email/i],
    ["with a phone number nobody can call", { phone: "call me maybe" }, /phone/i],
    ["with too few digits", { phone: "+60 12" }, /phone/i],
    ["with too many digits", { phone: "1".repeat(16) }, /phone/i],
    ["with a phone number padded past the limit", { phone: `012-345 6789${"-".repeat(20)}` }, /phone/i],
    ["with no kind of help", { helpTypes: [] }, /way to help/i],
    ["with an unknown kind of help", { helpTypes: ["admin"] }, /way to help/i],
    ["for fostering, which goes through the adoption application", { helpTypes: ["fostering"] }, /way to help/i],
    ["for shifts on no day", { availableDays: [] }, /day/i],
    ["for a day that does not exist", { availableDays: ["someday"] }, /day/i],
    ["with a note past the limit", { notes: "x".repeat(501) }, /500/],
  ])("%s", async (_label, change, message) => {
    const result = await submit(change);

    expect(result).toStrictEqual({ success: false, error: expect.stringMatching(message) });
    expect(db.volunteerApplication.create).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(0);
  });

  it("answers a call with no form at all", async () => {
    const result = await submitVolunteerApplicationAction(undefined as unknown as VolunteerApplicationInput);

    expect(result.success).toBe(false);
    expect(db.volunteerApplication.create).not.toHaveBeenCalled();
  });
});

describe("the rate limits", () => {
  it("refuses the eleventh application for one email, whatever its case", async () => {
    for (let i = 0; i < 10; i++) expect((await submit()).success).toBe(true);

    const result = await submit({ email: "AISYAH@example.test" });

    expect(result).toStrictEqual({ success: false, error: expect.stringMatching(/wait \d+ seconds/) });
    expect(db.volunteerApplication.create).toHaveBeenCalledTimes(10);
  });

  it("refuses the twenty-first from one address, however many emails it uses", async () => {
    vi.stubEnv("VERCEL", "1");
    mockRequestHeaders().set("x-vercel-forwarded-for", "203.0.113.7");
    for (let i = 0; i < 20; i++) expect((await submit({ email: `v${i}@example.test` })).success).toBe(true);

    expect((await submit({ email: "v20@example.test" })).success).toBe(false);
    expect(db.volunteerApplication.create).toHaveBeenCalledTimes(20);
  });

  it("spends both budgets in the shared table when there is a database", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1:1/nothing");
    vi.stubEnv("VERCEL", "1");
    mockRequestHeaders().set("x-vercel-forwarded-for", "203.0.113.7");

    expect((await submit()).success).toBe(true);
    // For each of the two budgets, a read that finds it unspent and then the upsert.
    expect(db.$queryRaw.mock.calls.map(([sql]) => /INSERT/.test(sql.join("?")))).toEqual([false, true, false, true]);
    expect(db.$transaction).toHaveBeenCalledTimes(2);
    // Each for ten minutes, bound in seconds.
    for (const [, ...bound] of db.$queryRaw.mock.calls) expect(bound).toContain(600);
  });

  it("refuses, and stores nothing, when a budget cannot be read", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1:1/nothing");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.$queryRaw.mockRejectedValue(new Error("connection refused"));

    const result = await submit();

    expect(result).toStrictEqual({ success: false, error: expect.stringContaining("Nothing was submitted") });
    // The read failed. A stand-in with no transaction would be refused the same way.
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.volunteerApplication.create).not.toHaveBeenCalled();
  });
});
