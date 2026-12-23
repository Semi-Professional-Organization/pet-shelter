import { prisma } from "./prisma";

/**
 * The `rate_limit_buckets` table, for `checkSharedRateLimit`
 * (`src/lib/security/sharedRateLimit.ts`), which owns the policy: hashing the
 * key, failing closed, and when to sweep. Errors propagate; nothing here falls
 * back to memory.
 */

/** How long Postgres may work on one spend, or wait for its row, before cancelling it. */
export const SPEND_STATEMENT_TIMEOUT_MS = 3_000;

/**
 * Prisma's default allows 2 s to get a connection and begin, and a database waking from idle can
 * take longer. The pool's default for a new connection is 10 s, so this matches it. `timeout` is
 * past the statement timeout, so the cancel that arrives first is the database's own.
 */
const SPEND_TRANSACTION = { maxWait: 10_000, timeout: 5_000 } as const;

/**
 * The seconds left in `hashedKey`'s window when its budget is spent, or null when it is not.
 *
 * Only a refusal may rest on this. Two callers can both read "not spent" for the last place, so
 * admitting one is `spendRateLimitBucket`'s to decide.
 *
 * A plain read. It writes nothing, and it does not wait for a row another caller has locked.
 *
 * ceiling: it has no timeout of its own, so a database that accepts the query and then stalls
 * holds the request until the function's own limit.
 */
export async function readSpentRateLimitBucket(
  hashedKey: string,
  windowMs: number,
  limit: number
): Promise<{ retryAfterSeconds: number } | null> {
  const [spent] = await prisma.$queryRaw<{ retryAfterSeconds: number }[]>`
    SELECT LEAST(CEIL(${windowMs / 1000}::double precision), GREATEST(1, CEIL(EXTRACT(EPOCH FROM (b."expiresAt" - now())))))::int
        AS "retryAfterSeconds"
    FROM "rate_limit_buckets" AS b
    WHERE b."key" = ${hashedKey} AND b."count" >= ${limit}::int AND b."expiresAt" > now()`;

  if (!spent) return null;
  if (!Number.isInteger(spent.retryAfterSeconds)) {
    throw new Error("rate_limit_buckets read returned no usable row");
  }
  return { retryAfterSeconds: spent.retryAfterSeconds };
}

/**
 * Spends one hit of `hashedKey`'s fixed window and returns the count after it.
 *
 * One upsert, so concurrent callers on separate connections serialise on the
 * row and cannot both read "under budget". Postgres evaluates every SET
 * expression against the row as it was, so both CASEs see the same old
 * `expiresAt`; RETURNING sees the row as written. Time is the database's
 * `now()`, so instance clocks never disagree about a window.
 *
 * `now()` is each transaction's start, so a caller that began before the row's
 * writer can see slightly more than the window left; `retryAfterSeconds` is
 * clamped to the window so nobody is told to wait 61 seconds for a 60-second one.
 *
 * The timeout is set for this transaction only, so no later query on the same
 * connection inherits it.
 *
 * ceiling: `statement_timeout` counts from the statement reaching the server. It
 * covers a wait for the row's lock and a slow server. It does not cover a dead
 * network or the wait for a pool connection.
 *
 * The count is capped at `cap` so a flood cannot walk it towards int4 overflow.
 * `cap` must be a positive int4; `checkSharedRateLimit` passes `limit + 1`.
 */
export async function spendRateLimitBucket(
  hashedKey: string,
  windowMs: number,
  cap: number
): Promise<{ count: number; retryAfterSeconds: number }> {
  const setStatementTimeout = prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(SPEND_STATEMENT_TIMEOUT_MS)}, true)`;
  const upsert = prisma.$queryRaw<{ count: number; retryAfterSeconds: number }[]>`
    INSERT INTO "rate_limit_buckets" AS b ("key", "count", "expiresAt")
    VALUES (${hashedKey}, 1, now() + make_interval(secs => ${windowMs / 1000}::double precision))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN b."expiresAt" <= now() THEN 1 ELSE LEAST(b."count" + 1, ${cap}::int) END,
      "expiresAt" = CASE WHEN b."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE b."expiresAt" END
    RETURNING "count",
      LEAST(CEIL(${windowMs / 1000}::double precision), GREATEST(1, CEIL(EXTRACT(EPOCH FROM (b."expiresAt" - now())))))::int
        AS "retryAfterSeconds"`;
  const [, rows] = await prisma.$transaction([setStatementTimeout, upsert], SPEND_TRANSACTION);

  const row = rows[0];
  // A thrown error is what makes the caller fail closed: a missing or
  // non-integer count must never reach `count > limit` (`NaN > limit` is false).
  // `Number.isInteger` does not coerce, so null and strings are rejected too.
  if (!row || !Number.isInteger(row.count) || !Number.isInteger(row.retryAfterSeconds)) {
    throw new Error("rate_limit_buckets upsert returned no usable row");
  }
  return { count: row.count, retryAfterSeconds: row.retryAfterSeconds };
}

/** Deletes every bucket whose window has ended. */
export async function sweepExpiredRateLimitBuckets(): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "rate_limit_buckets" WHERE "expiresAt" < now()`;
}
