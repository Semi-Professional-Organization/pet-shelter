-- Removes everything migration.sql beside this file added: the three auth_* tables and the two
-- "users" columns, with whatever they hold.
--
-- YOU NORMALLY DO NOT NEED THIS. To undo a bad deploy, roll back the code only and leave the
-- database alone (docs/runbooks/RUNBOOK_RELEASE_AND_ROLLBACK.md section 4, step 1): older builds
-- ignore the new tables and columns.
--
-- ROLL THE CODE BACK FIRST, AND RUN THIS ONLY ONCE NO BUILD FROM STEP 2 OR LATER IS SERVING. This
-- is the opposite order to 20261216_staff_access_requests. While a build from step 2 is serving,
-- running this makes inviting a new address fail, and the public request form answers
-- differently for an address that already has a row.
--
-- WHAT IT DESTROYS. Before step 3 the tables are empty and nothing is lost. After step 3 it ends
-- every staff session, for good.
--
-- IT NEVER DELETES THE ONLY COPY OF A PASSWORD. If "auth_accounts" holds one that "users" does not,
-- it stops with an error and changes nothing. Expect that from step 5 on. Before step 5,
-- verify-backfill.sql lists those people. To go ahead, first find out which password is the right
-- one for each. If it is the one in "auth_accounts", copy it into "users". If it is the one in
-- "users", delete the "auth_accounts" row.
--
-- If it stops with "canceling statement due to lock timeout" or "deadlock detected", nothing has
-- changed: run it again. The 5 seconds are per lock, so it can take longer in total.
--
-- One DO block, so it is applied completely or not at all. Safe to re-run. Afterwards
-- `npm run db:check-drift` from a checkout without step 2 reports no drift from this work.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  IF to_regclass('public.auth_accounts') IS NOT NULL THEN
    -- Lock before looking: a password saved between the check and the DROP would be lost.
    LOCK TABLE "public"."users", "public"."auth_accounts" IN ACCESS EXCLUSIVE MODE;
    -- Read through to_jsonb, so that this also works once step 5 has dropped "passwordHash".
    IF EXISTS (
      SELECT 1
        FROM "public"."auth_accounts" a
        JOIN "public"."users" u ON u."id" = a."userId"
       WHERE a."password" IS NOT NULL
         AND a."password" IS DISTINCT FROM to_jsonb(u) ->> 'passwordHash'
    ) THEN
      RAISE EXCEPTION 'auth_accounts holds a password that users does not. Nothing was changed. See the header.';
    END IF;
  END IF;

  DROP TABLE IF EXISTS "public"."auth_verifications";
  DROP TABLE IF EXISTS "public"."auth_accounts";
  DROP TABLE IF EXISTS "public"."auth_sessions";
  ALTER TABLE "public"."users"
    DROP COLUMN IF EXISTS "image",
    DROP COLUMN IF EXISTS "emailVerified";
END $$;
