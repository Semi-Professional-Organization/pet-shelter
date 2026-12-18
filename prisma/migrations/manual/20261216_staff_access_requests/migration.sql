-- Staff access requests (#322): two new "UserStatus" values and two nullable columns on
-- "users". Purely additive. No existing row, value or default changes, so there is nothing
-- to back-fill and nothing a later `prisma db push` would drop.
--
-- Additive is not the same as safe to roll back. The #322 code WRITES the two new values, and
-- a build from before #322 cannot read them back; see "Rolling the code back" below.
--
-- WHY THIS EXISTS
--
-- Signing up on /admin/login no longer creates a working account. It records a request,
-- a "users" row with status PENDING and no usable password, which a Super Admin approves
-- (it becomes an ordinary INVITED member and gets the invitation email) or rejects
-- (status REJECTED, kept as a record). A request lapses 7 days after it was made;
-- "accessRequestExpiresAt" holds that moment and "accessRequestNote" the requester's
-- optional note to the approver.
--
-- ORDER MATTERS: APPLY THIS TO PRODUCTION BEFORE #322 MERGES
--
-- `main` deploys to production on merge, so "before the code deploys" means before the merge.
-- The new code writes PENDING and REJECTED, and its member reads select both new columns.
-- Deployed without this file, staff sign-in and existing sessions keep working (sign-in reads
-- only the columns that existed before #322), but every read that selects a new column fails:
-- the request form answers "Access requests are temporarily unavailable", Approve and Reject
-- fail, and the Members page shows "Could not reach the staff database" with an empty roster.
-- Inviting a member, changing a role or status, and redeeming an invitation at /admin/invite
-- fail with it, because they read the same columns. With this file and the old code, nothing
-- changes: the old code never writes the new values and never reads the new columns.
--
-- ROLLING THE CODE BACK AFTER THIS IS LIVE: RUN rollback.sql, TWICE
--
-- Once a PENDING or REJECTED row exists, a build from before #322 cannot decode it: its
-- Prisma client throws on any read whose result includes an enum value it does not know.
-- Sign-in still works for every ordinary account, so signing in shows nothing wrong. The
-- Members page shows it: its roster read meets every row, so it fails with "Could not reach
-- the staff database" and an empty roster. And every lookup of a requester's own address
-- throws, so that address cannot sign in, sign up or be invited there. rollback.sql moves
-- those rows to SUSPENDED, which every build understands and which still refuses sign-in.
-- Run it BEFORE promoting the older build, and AGAIN once that build is live: until then the
-- #322 code is still serving, and its public form can add PENDING rows after the first run.
-- It is safe to re-run. The enum values themselves stay: PostgreSQL cannot drop one, and an
-- unused value is harmless.
--
-- Safety:
--   * `ALTER TYPE ... ADD VALUE` is allowed inside a transaction on PostgreSQL 12+, but the
--     new values cannot be used in the same transaction. Nothing here uses them.
--   * Safe to re-run: every statement is IF NOT EXISTS.
--   * Every type and table is named with its schema, so the result does not depend on the
--     session's search_path.
--   * Takes the advisory lock the other manual migrations take, so concurrent appliers queue.
--     It is taken before the lock timeout is set, so it waits for as long as another manual
--     migration holds it.
--   * ADD COLUMN of a nullable column with no default is a catalogue change only; no table
--     rewrite. It still takes an ACCESS EXCLUSIVE lock on "users", which every sign-in and
--     session check reads; the 5-second lock timeout gives up instead of stalling them.
--   * The advisory lock and the lock timeout both hold only when this file runs as ONE
--     transaction. Run statement by statement, as an editor might, `pg_advisory_xact_lock` is
--     its own transaction and releases at once, and SET LOCAL outside a transaction does
--     nothing, so an ADD COLUMN queued behind another transaction's lock on "users" waits with
--     no limit, and every sign-in queues behind it. The same caveat is carried by
--     20260917_status_enums and 20260922_pets_birth_date, which set the timeout inside DO
--     blocks for that reason; this file does not. So paste the whole file and run it at once,
--     never one statement at a time. Whether the Neon SQL editor sends a pasted file as one
--     transaction has not been observed.
--
-- Apply: paste this whole file into the Neon SQL editor for the production branch and run it
-- at once, then run the checks at the bottom. Then run `npm run db:check-drift` from a
-- checkout of the #322 branch, or of `main` once #322 has merged: it should report no drift.
-- From a checkout without #322 (`main` before the merge included) it reports the two columns
-- and the enum values as DESTRUCTIVE drift, because it compares the database with that
-- checkout's older schema.prisma. That is expected after a correct apply; do not "fix" it.
--
-- Rehearsed 2026-12-16 with rehearse.mjs beside this file, on in-memory PGlite (PostgreSQL 17),
-- not against production: the enum gains both values in order, both columns arrive nullable
-- with no default, no existing row changes, re-running is a no-op, the new values are writable
-- after COMMIT, an off-enum status is still refused, and rollback.sql moves PENDING and
-- REJECTED rows to SUSPENDED and is itself re-runnable. Ten checks, all passed.

BEGIN;

SELECT pg_advisory_xact_lock(4210771001);
SET LOCAL lock_timeout = '5s';

ALTER TYPE "public"."UserStatus" ADD VALUE IF NOT EXISTS 'PENDING';
ALTER TYPE "public"."UserStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "accessRequestExpiresAt" TIMESTAMP(3);
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "accessRequestNote" TEXT;

COMMIT;

-- Checks, after COMMIT.
--
-- 1. Expect ACTIVE, INVITED, SUSPENDED, PENDING, REJECTED:
--
--     SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
--     WHERE t.typname = 'UserStatus' ORDER BY e.enumsortorder;
--
-- 2. Expect two rows, both nullable, no default:
--
--     SELECT column_name, data_type, is_nullable, column_default
--     FROM information_schema.columns
--     WHERE table_schema = 'public' AND table_name = 'users'
--       AND column_name IN ('accessRequestExpiresAt', 'accessRequestNote');
--
-- 3. Expect the same per-status counts as before applying (no row changed):
--
--     SELECT status::text, count(*) FROM "public"."users" GROUP BY 1 ORDER BY 1;
