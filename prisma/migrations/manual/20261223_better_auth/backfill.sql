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
--   3. The same way after going forward from a rollback of step 3.
-- Run it no earlier than that: nothing reads the copy before step 3, so an early one can only go
-- stale.
--
-- It adds missing rows and never changes an existing one. That covers every password the old build
-- can set, because it sets one only when an invitation is accepted. A password changed by hand in
-- SQL after a run is not copied; the check at the bottom lists that person. ON CONFLICT DO UPDATE
-- would copy it, and would also replace a newer password chosen after step 3 with the old one.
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

-- Check, after every run. Expect no rows: everyone who should have a sign-in row has one, holding
-- the password hash "users" holds, and nobody else has one. It shows no password hash.
--
-- For "a different password hash", running this file again changes nothing. Find out which
-- password is the right one. If it is the one in "users", delete that person's "auth_accounts" row
-- and run this file again.
--
--     SELECT u."email", u."status"::text AS "status",
--            CASE WHEN u."status" NOT IN ('ACTIVE', 'SUSPENDED') THEN 'has a sign-in row but is not a member'
--                 WHEN a."id" IS NULL THEN 'no sign-in row'
--                 ELSE 'sign-in row holds a different password hash' END AS "problem"
--       FROM "public"."users" u
--       LEFT JOIN "public"."auth_accounts" a
--         ON a."providerId" = 'credential' AND a."accountId" = u."id" AND a."userId" = u."id"
--      WHERE CASE WHEN u."status" IN ('ACTIVE', 'SUSPENDED')
--                 THEN a."password" IS DISTINCT FROM u."passwordHash"
--                 ELSE a."id" IS NOT NULL END
--      ORDER BY u."email";
