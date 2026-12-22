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
-- every staff session and deletes every password held only in "auth_accounts", and neither can be
-- brought back. Run the check at the bottom of backfill.sql first: everyone it lists with "a
-- different password hash" would go back to the password held in "users".
--
-- NOT AFTER STEP 5. Once "users"."passwordHash" is dropped, "auth_accounts" holds the only copy of
-- every password, so this file then stops with an error and changes nothing.
--
-- If it stops with "canceling statement due to lock timeout" or "deadlock detected", nothing has
-- changed: run it again. The 5 seconds are per lock, so it can take longer in total.
--
-- One DO block, so it is applied completely or not at all. Safe to re-run. Afterwards
-- `npm run db:check-drift` from a checkout without step 2 reports no drift from this work.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'passwordHash'
  ) THEN
    RAISE EXCEPTION 'users.passwordHash is gone, so auth_accounts holds the only copy of every password. Nothing was changed.';
  END IF;

  DROP TABLE IF EXISTS "public"."auth_verifications";
  DROP TABLE IF EXISTS "public"."auth_accounts";
  DROP TABLE IF EXISTS "public"."auth_sessions";
  ALTER TABLE "public"."users"
    DROP COLUMN IF EXISTS "image",
    DROP COLUMN IF EXISTS "emailVerified";
END $$;
