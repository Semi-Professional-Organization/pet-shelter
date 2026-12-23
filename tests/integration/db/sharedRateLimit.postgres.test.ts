import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { checkSharedRateLimit, rateLimitKeyDigest } from "@/lib/security/sharedRateLimit";
import {
  readSpentRateLimitBucket,
  spendRateLimitBucket,
  SPEND_STATEMENT_TIMEOUT_MS,
  sweepExpiredRateLimitBuckets,
} from "@/lib/server/rateLimitBuckets";
import { requireDatabaseUrl, assertDatabaseReachable } from "./support/database";

/**
 * The shared registration limiter, against a real server (#213).
 *
 * What only Postgres can show: that the upsert is atomic, so callers racing
 * from separate connections (standing in for separate serverless instances)
 * cannot all read "under budget", that the window resets from the row's own
 * `expiresAt`, not from any instance's clock, that a refusal leaves the row as it
 * was, and that a spend stuck behind a lock gives up.
 *
 * The race is run against `spendRateLimitBucket` directly so the counts each
 * caller was handed can be read back.
 */

const PROBE_PREFIX = "probe-2999:";
const probeKey = () => `${PROBE_PREFIX}${randomUUID()}`;
const hashed = rateLimitKeyDigest;
const probeKeys: string[] = [];

function key(): string {
  const k = probeKey();
  probeKeys.push(hashed(k));
  return k;
}

/** Which transaction wrote the row `k` has now, and which one last locked it. */
async function rowVersion(k: string): Promise<{ writtenBy: string; lockedBy: string; count: number }> {
  const [row] = await prisma.$queryRaw<{ writtenBy: string; lockedBy: string; count: number }[]>`
    SELECT xmin::text AS "writtenBy", xmax::text AS "lockedBy", "count"
    FROM "rate_limit_buckets" WHERE "key" = ${hashed(k)}`;
  return row;
}

/** Runs `work` while another transaction holds the lock on the row of `k`. */
function whileRowIsLocked<T>(k: string, work: () => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "key" FROM "rate_limit_buckets" WHERE "key" = ${hashed(k)} FOR UPDATE`;
      return work();
    },
    { timeout: 20_000 }
  );
}

/**
 * The `statement_timeout` every pooled connection has, by server process.
 *
 * More queries at once than the pool has connections, each held open for a moment, so every
 * connection has to take one.
 */
async function statementTimeoutByConnection(): Promise<Record<string, string>> {
  const queries = 24;
  const samples = await Promise.all(
    Array.from(
      { length: queries },
      () => prisma.$queryRaw<{ pid: number; setting: string }[]>`
        SELECT pg_backend_pid() AS "pid", current_setting('statement_timeout') AS "setting" FROM pg_sleep(0.2)`
    )
  );
  const byConnection = Object.fromEntries(samples.map(([{ pid, setting }]) => [pid, setting]));
  if (Object.keys(byConnection).length === queries) throw new Error("The pool holds more connections than this samples.");
  return byConnection;
}

describe("checkSharedRateLimit against Postgres", () => {
  beforeAll(async () => {
    requireDatabaseUrl();
    await assertDatabaseReachable();
  });

  // No random sweep: it would run after the test, and could delete a row a
  // test has just aged on purpose. The sweep has its own probe below.
  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.rateLimitBucket.deleteMany({ where: { key: { in: probeKeys } } });
    probeKeys.length = 0;
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("hands 25 concurrent hits on one key the counts 1 to 10, then the cap", async () => {
    const k = key();
    const counts = await Promise.all(
      Array.from({ length: 25 }, () => spendRateLimitBucket(hashed(k), 60_000, 11).then((r) => r.count))
    );

    // Atomic: every count from 1 to 10 handed out exactly once, so exactly ten
    // callers read "under budget"; the rest are held at the cap.
    expect(counts.sort((a, b) => a - b)).toEqual([...Array.from({ length: 10 }, (_, i) => i + 1), ...Array(15).fill(11)]);
    const row = await prisma.rateLimitBucket.findUnique({ where: { key: hashed(k) } });
    expect(row?.count).toBe(11);
  });

  it("admits exactly the limit when 25 checks race on one key", async () => {
    const k = key();
    const results = await Promise.all(Array.from({ length: 25 }, () => checkSharedRateLimit(k, 10, 60_000)));

    expect(results.filter((result) => result.success)).toHaveLength(10);
    expect(results.filter((result) => "unavailable" in result)).toEqual([]);
  });

  it("sweeps expired rows and only those", async () => {
    const spent = key();
    const live = key();
    await spendRateLimitBucket(hashed(spent), 60_000, 2);
    await spendRateLimitBucket(hashed(live), 60_000, 2);
    await prisma.$executeRaw`
      UPDATE "rate_limit_buckets" SET "expiresAt" = now() - interval '1 second' WHERE "key" = ${hashed(spent)}`;

    await sweepExpiredRateLimitBuckets();

    expect(await prisma.rateLimitBucket.findUnique({ where: { key: hashed(spent) } })).toBeNull();
    expect(await prisma.rateLimitBucket.findUnique({ where: { key: hashed(live) } })).not.toBeNull();
  });

  it("refuses from the row once the budget is spent, not from any local count", async () => {
    const k = key();
    // Spent out-of-band, as another instance would: this process has counted nothing.
    for (let i = 0; i < 3; i++) await spendRateLimitBucket(hashed(k), 60_000, 4);

    const refused = await checkSharedRateLimit(k, 3, 60_000);
    expect(refused).toMatchObject({ success: false, remaining: 0 });
    expect(refused).not.toHaveProperty("unavailable");
  });

  it("stores the keyed digest, never the key it was given", async () => {
    const k = key();
    await checkSharedRateLimit(k, 5, 60_000);

    expect(await prisma.rateLimitBucket.findUnique({ where: { key: hashed(k) } })).toMatchObject({ count: 1 });
    const raw = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM "rate_limit_buckets" WHERE "key" LIKE ${PROBE_PREFIX + "%"}`;
    expect(raw[0].n).toBe(0);
  });

  it("accepts a window that is not a whole number of milliseconds or fits no int4", async () => {
    await expect(spendRateLimitBucket(hashed(key()), 1.5, 2)).resolves.toMatchObject({ count: 1 });
    const k = key();
    await expect(spendRateLimitBucket(hashed(k), 3_000_000_000, 2)).resolves.toMatchObject({ count: 1 });

    const spent = await readSpentRateLimitBucket(hashed(k), 3_000_000_000, 1);
    expect(spent?.retryAfterSeconds).toBeGreaterThan(2_999_000);
    expect(spent?.retryAfterSeconds).toBeLessThanOrEqual(3_000_000);
  });

  it("tells a refused caller how long the window has left", async () => {
    const k = key();
    for (let i = 0; i < 3; i++) await checkSharedRateLimit(k, 3, 60_000);
    const refused = await checkSharedRateLimit(k, 3, 60_000);

    expect(refused.success).toBe(false);
    const retry = "retryAfterSeconds" in refused ? refused.retryAfterSeconds : NaN;
    expect(retry).toBeGreaterThan(50);
    expect(retry).toBeLessThanOrEqual(60);
  });

  it("starts a fresh window once the row's window has ended", async () => {
    const k = key();
    for (let i = 0; i < 4; i++) await spendRateLimitBucket(hashed(k), 60_000, 4);
    expect((await checkSharedRateLimit(k, 3, 60_000)).success).toBe(false);

    // Age the row past its window rather than sleep a minute.
    await prisma.$executeRaw`
      UPDATE "rate_limit_buckets" SET "expiresAt" = now() - interval '1 second' WHERE "key" = ${hashed(k)}`;
    const fresh = await checkSharedRateLimit(k, 3, 60_000);
    expect(fresh).toEqual({ success: true, remaining: 2, retryAfterSeconds: 0 });
  });

  it("leaves the row as it was when it refuses", async () => {
    const k = key();
    await checkSharedRateLimit(k, 2, 60_000);
    const once = await rowVersion(k);
    await checkSharedRateLimit(k, 2, 60_000);
    const spent = await rowVersion(k);
    // An admitted hit does write, so the comparison below can fail.
    expect(spent.writtenBy).not.toBe(once.writtenBy);

    for (let i = 0; i < 5; i++) expect(await checkSharedRateLimit(k, 2, 60_000)).toMatchObject({ success: false, remaining: 0 });

    expect(await rowVersion(k)).toEqual(spent);
  });

  it("refuses a spent budget at once while another transaction holds its row", async () => {
    const k = key();
    await spendRateLimitBucket(hashed(k), 60_000, 2);

    const refused = await whileRowIsLocked(k, () => checkSharedRateLimit(k, 1, 60_000));

    expect(refused).toMatchObject({ success: false, remaining: 0 });
    expect(refused).not.toHaveProperty("unavailable");
  });

  it("gives up on a row another transaction holds, and answers that the budget is unavailable", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const k = key();
    await spendRateLimitBucket(hashed(k), 60_000, 6);

    const { spend, check, waited } = await whileRowIsLocked(k, async () => {
      const started = performance.now();
      const [spend, check] = await Promise.allSettled([
        spendRateLimitBucket(hashed(k), 60_000, 6),
        checkSharedRateLimit(k, 5, 60_000),
      ]);
      return { spend, check, waited: performance.now() - started };
    });

    expect(spend.status).toBe("rejected");
    // Postgres cancelled it. Prisma's own transaction limit would say something else.
    expect(String("reason" in spend && spend.reason)).toContain("statement timeout");
    expect(check).toEqual({ status: "fulfilled", value: { success: false, unavailable: true } });
    // query_canceled, by its code alone: the message can quote a query.
    expect(error.mock.calls[0]?.[1]).toMatchObject({ sqlState: "57014" });
    expect(waited).toBeGreaterThan(SPEND_STATEMENT_TIMEOUT_MS - 200);
    expect(waited).toBeLessThan(SPEND_STATEMENT_TIMEOUT_MS + 1_500);
    // Neither hit was counted.
    expect((await rowVersion(k)).count).toBe(1);
  }, 20_000);

  it("leaves no statement timeout on the connection it used", async () => {
    await spendRateLimitBucket(hashed(key()), 60_000, 2);

    // Not "the same as before": earlier tests in this file spend on every pooled connection, so
    // a timeout that leaked would already be on all of them.
    const settings = Object.values(await statementTimeoutByConnection());
    expect(settings.length).toBeGreaterThan(0);
    for (const setting of settings) {
      const [limited] = await prisma.$queryRaw<{ ms: number }[]>`
        SELECT (EXTRACT(EPOCH FROM ${setting}::interval) * 1000)::int AS "ms"`;
      expect(limited.ms).not.toBe(SPEND_STATEMENT_TIMEOUT_MS);
    }
  }, 20_000);
});
