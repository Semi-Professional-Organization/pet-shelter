-- Better Auth, step 2 of docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md: three empty tables
-- ("auth_sessions", "auth_accounts", "auth_verifications") and two columns on "users"
-- ("emailVerified", "image"). Purely additive. No existing row, value, default or index changes.
--
-- WHY THIS EXISTS
--
-- Staff sign-in moves to Better Auth in step 3. It keeps sessions, password hashes and reset
-- tokens in these tables, and expects these two columns on "users". Nothing uses the tables until
-- step 3, so applying this changes nothing for anyone who signs in today. The step 2 code does write
-- "emailVerified" whenever it adds a user, which is why the order below matters.
--
-- ORDER MATTERS: APPLY THIS TO PRODUCTION BEFORE THE STEP 2 PULL REQUEST MERGES
--
-- `main` deploys to production on merge. The code already live is unaffected by this file. If
-- the step 2 code goes live first, sign-in, existing sessions, the Members page, role and status
-- changes, approving and rejecting requests, and accepting an invitation all keep working. Two
-- things fail, because Prisma names "emailVerified" whenever it inserts a user:
--   * Inviting a new address: "Failed to invite staff member." The dialog stays open in front of
--     that message; close it to read it.
--   * Requesting access from a new address: "Access requests are temporarily unavailable." An
--     address that already has a row still gets the usual thank-you, so for as long as this lasts
--     the public form shows which addresses have one.
-- Neither saves anything, so both have to be done again afterwards. Applying this file ends both
-- at once, with no redeploy.
--
-- ROLLING THE CODE BACK AFTER THIS IS LIVE: DO NOTHING HERE
--
-- Older builds ignore the new tables and columns. Leave them in place. rollback.sql beside this
-- file is for removing them for good; read its header first.
--
-- Safety:
--   * One DO block and no BEGIN/COMMIT, on purpose. It is a single statement, so it is applied
--     completely or not at all, whether the editor sends the file whole or in pieces. After an
--     error nothing is left behind, and the file can simply be run again.
--   * Safe to re-run: every statement is IF NOT EXISTS, and a second run changes nothing. It does
--     lock "users" for a moment again, and once step 3 is live that can make somebody's sign-in
--     fail, so do not run it then. The file to run around step 3 is backfill.sql.
--   * IF NOT EXISTS also means that an object which already has one of these names is kept as it
--     is, right or wrong. verify.sql beside this file shows whether everything is right.
--   * It gives up after 5 seconds on any lock it cannot get ("canceling statement due to lock
--     timeout"). Nothing has changed then: run it again. The advisory lock is the one most other
--     manual migrations take, so it never runs at the same time as one of those. The files in
--     20261105_drop_receipt_tax_columns do not take it: finish one before starting the other.
--   * ADD COLUMN with a constant default does not rewrite "users". It takes an ACCESS EXCLUSIVE
--     lock, which every sign-in and session check waits behind: about a quarter of a second in
--     rehearsal, and never more than the time it takes to give up.
--   * Every table is named with its schema, so the result does not depend on the search_path.
--   * Constraint and index names are the ones Prisma generates. With any other name db:check-drift
--     reports a RENAME for ever, and for an index it counts that as destructive and blocks
--     `npm run db:push`.
--
-- Apply, as docs/runbooks/RUNBOOK_RELEASE_AND_ROLLBACK.md section 3 has it:
--   1. From the main checkout, on an up-to-date `main`: `npm run db:check-drift`. The "Target:"
--      line must name production. Expect "No drift". DROP COLUMN lines for "donations",
--      "donation_pledges" and "pet_sponsorships" are not from this work: they mean
--      20261105_drop_receipt_tax_columns was never finished there. They do not stop this file.
--      Anything else: stop and ask.
--   2. Try it on real data: in the Neon Console create a branch from production as it is now. In the
--      SQL editor, on that branch, paste this whole file and run it once. Then paste verify.sql and
--      run it. Expect one row: OK, 45 things expected, 45 match, 0 differ. Delete the branch.
--   3. Run the same two files on the branch Vercel previews use, and keep it. It is an older copy of
--      production, so it does not replace the trial in step 2.
--   4. Snapshot production: Neon Console, Backup & Restore, Create snapshot. The Free plan keeps one,
--      so delete the previous one first.
--   5. On the production branch, run the same two files. Expect the same row.
--   6. Merge, update `main`, and run `npm run db:check-drift` again. Expect what step 1 showed.
-- Between steps 5 and 6, a checkout without step 2 (`main` included) reports six DESTRUCTIVE
-- statements: two DROP CONSTRAINT, one ALTER TABLE "users" and three DROP TABLE. That is expected.
-- Do not "fix" it: a forced `prisma db push` from such a checkout would try to drop all of this.
-- Do not run backfill.sql now. It belongs to step 3; its header says when.
--
-- Rehearsed 2026-12-23, not against production. rehearse.mjs beside this file (in-memory
-- PostgreSQL 17): 40 checks passed. It compares the result with Prisma's own DDL, names included,
-- and six deliberately broken copies of this file are each noticed. The finished files also ran on
-- real PostgreSQL 14.25, 15.20, 16.16, 17.12 and 18.7 servers, each with the same result.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  ALTER TABLE "public"."users"
    ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "image" TEXT;

  CREATE TABLE IF NOT EXISTS "public"."auth_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auth_sessions_userId_fkey" FOREIGN KEY ("userId")
      REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "auth_sessions_token_key" ON "public"."auth_sessions"("token");
  CREATE INDEX IF NOT EXISTS "auth_sessions_userId_idx" ON "public"."auth_sessions"("userId");

  CREATE TABLE IF NOT EXISTS "public"."auth_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "password" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auth_accounts_userId_fkey" FOREIGN KEY ("userId")
      REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "auth_accounts_providerId_accountId_key"
    ON "public"."auth_accounts"("providerId", "accountId");
  CREATE INDEX IF NOT EXISTS "auth_accounts_userId_idx" ON "public"."auth_accounts"("userId");

  CREATE TABLE IF NOT EXISTS "public"."auth_verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_verifications_pkey" PRIMARY KEY ("id")
  );
  CREATE INDEX IF NOT EXISTS "auth_verifications_identifier_idx"
    ON "public"."auth_verifications"("identifier");
END $$;
