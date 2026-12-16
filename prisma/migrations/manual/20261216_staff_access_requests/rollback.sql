-- Makes the database safe for a build from before #322, after migration.sql beside this file
-- has been applied and the #322 code has run.
--
-- RUN THIS BEFORE PROMOTING THE OLDER BUILD, not after. An older build's Prisma client cannot
-- decode PENDING or REJECTED; the first read of "users" that meets such a row throws, and
-- staff sign-in fails until this runs.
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
