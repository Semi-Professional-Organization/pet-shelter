-- Makes the database safe for a build from before #322, after migration.sql beside this file
-- has been applied and the #322 code has run.
--
-- RUN THIS TWICE: BEFORE PROMOTING THE OLDER BUILD, AND AGAIN ONCE IT IS LIVE. Until the older
-- build is serving, the #322 code is, and its public request form can add PENDING rows after
-- the first run. With Vercel's Instant Rollback that window is short; reverting and
-- redeploying makes it the whole build. The second run catches whatever arrived in it.
--
-- What a row left behind breaks: an older build's Prisma client cannot decode PENDING or
-- REJECTED, and throws on any read whose result includes one. Staff sign-in still works for
-- every ordinary account, so a successful sign-in proves nothing. What fails is:
--   * the Members page: its roster read meets every row, so it shows "Could not reach the
--     staff database" with an empty roster;
--   * the requester's own address: every lookup of it throws, so it cannot sign in, sign up
--     or be invited.
-- Check a rollback by loading the Members page, not by signing in.
--
-- What it does: every PENDING (an access request awaiting review) and REJECTED (a declined
-- request) row becomes SUSPENDED. SUSPENDED refuses sign-in in every build, and none of these
-- rows has a usable password anyway, so nobody gains or loses access. The requests stop
-- showing as requests; the audit log still records each one.
--
-- What it does not do:
--   * Drop the enum values. PostgreSQL cannot remove an enum value, and an unused one is
--     harmless to every build.
--   * Drop the two columns. Older builds never read them. Dropping them would lose each
--     request's note and expiry, which re-deploying #322 later would want back. To remove them
--     anyway, once nothing reads them:
--
--         ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "accessRequestExpiresAt";
--         ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "accessRequestNote";
--
-- Because neither is removed, `npm run db:check-drift` from a checkout without #322 (a
-- reverted `main` included) reports the columns and the enum values as DESTRUCTIVE drift.
-- That is expected after a rollback.
--
-- Safe to re-run.

BEGIN;

SELECT pg_advisory_xact_lock(4210771001);
SET LOCAL lock_timeout = '5s';

UPDATE "public"."users"
SET "status" = 'SUSPENDED', "updatedAt" = now()
WHERE "status" IN ('PENDING', 'REJECTED');

COMMIT;

-- Check, after COMMIT. Expect no PENDING or REJECTED row:
--
--     SELECT status::text, count(*) FROM "public"."users" GROUP BY 1 ORDER BY 1;
