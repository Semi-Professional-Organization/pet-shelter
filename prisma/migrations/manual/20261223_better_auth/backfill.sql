-- DO NOT RUN THIS WITH STEP 2. It belongs to step 3 of docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md
-- (switch sign-in), and is here because it was rehearsed with the tables it fills.
--
-- Gives every ACTIVE and SUSPENDED member the "auth_accounts" row Better Auth signs them in from,
-- with a copy of the password hash they have now. Everyone keeps their password.
--
-- WHEN TO RUN IT, after migration.sql:
--   1. Just before step 3 merges.
--   2. Again once the step 3 build is live and the old one has stopped serving. An invitation
--      accepted on the old build in between writes only "users", and that person cannot sign in
--      until this has run again.
--   3. The same way when going forward again after a rollback of step 3. First, before that build is
--      live, run DELETE FROM "public"."auth_sessions"; or somebody who signed out on the old build is
--      signed in again.
-- Run it on production no earlier than that: nothing reads the copy before step 3, so an early one can
-- only go stale. The branch Vercel previews use needs it before anybody can sign in to the step 3
-- preview.
--
-- It adds missing rows and never changes an existing one. That covers every password the old build
-- can set, because it sets one only when an invitation is accepted. A password changed by hand in
-- SQL after a run is not copied; verify-backfill.sql lists that person. ON CONFLICT DO UPDATE would
-- copy it, and would also replace a newer password chosen after step 3 with the old one.
--
-- AFTER EVERY RUN, paste and run verify-backfill.sql. Expect no rows.
--
-- INVITED, PENDING and REJECTED people are left out. The hash they hold is an unusable placeholder,
-- and with DO NOTHING a copy of it would stay after they choose a password and lock them out.
-- Somebody suspended before they ever accepted is SUSPENDED, so their placeholder is copied. It opens
-- nothing, and no screen makes them INVITED again. If that is ever done by SQL, delete their
-- "auth_accounts" row too.
--
-- Safety: one DO block, applied completely or not at all, and safe to re-run. It writes nothing to
-- "users" and does not block sign-in. If it stops with "canceling statement due to lock timeout",
-- run it again. If it stops with "duplicate key value violates unique constraint
-- "auth_accounts_pkey"", nothing was saved: somebody added a row with one of these ids by hand.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  INSERT INTO "public"."auth_accounts" ("id", "userId", "accountId", "providerId", "password", "updatedAt")
  SELECT 'cred_' || "id", "id", "id", 'credential', "passwordHash", CURRENT_TIMESTAMP
    FROM "public"."users"
   WHERE "status" IN ('ACTIVE', 'SUSPENDED')
  ON CONFLICT ("providerId", "accountId") DO NOTHING;
END $$;
