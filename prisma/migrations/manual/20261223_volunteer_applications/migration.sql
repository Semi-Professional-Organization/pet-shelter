-- Volunteer applications (#263): one new, empty table, "volunteer_applications". Purely additive.
-- No existing table, row or index is touched or locked.
--
-- ORDER: APPLY THIS TO PRODUCTION BEFORE THE #263 PULL REQUEST MERGES
--
-- `main` deploys on merge. If the code goes first, every volunteer application is refused with "We
-- could not confirm that your application was saved", and nothing is stored or emailed. Nothing else
-- reads this table, so the rest of the site is unaffected either way. Applying this ends the refusals
-- at once, with no redeploy.
--
-- TO UNDO A BAD DEPLOY, roll back the code and leave this table alone: older builds ignore it.
-- rollback.sql beside this file is for removing it for good.
--
-- Safety:
--   * One DO block, so it is applied completely or not at all however the editor sends it.
--   * Safe to re-run. IF NOT EXISTS keeps a table that already has this name, right or wrong, which is
--     why step 4 below checks the result.
--   * It gives up after 5 seconds if another manual migration holds the advisory lock. Nothing has
--     changed then: run it again.
--
-- Apply, as docs/runbooks/RUNBOOK_RELEASE_AND_ROLLBACK.md section 3 has it:
--   1. In the Neon Console create a branch from production, paste this whole file into the SQL editor
--      on that branch, run it, then delete the branch.
--   2. Snapshot production (Backup & Restore, Create snapshot).
--   3. Run this whole file on the production branch, and on the branch Vercel previews use.
--   4. From a checkout of the #263 branch that has production's connection: `npm run db:check-drift`.
--      The "Target:" line must name production, and nothing listed may name "volunteer_applications".
--      Until #263 merges, a checkout without it (`main` included) reports DROP TABLE
--      "volunteer_applications" as destructive. That is expected: do not push from there.
--
-- Rehearsed with rehearse.mjs beside this file, never against production.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  CREATE TABLE IF NOT EXISTS "public"."volunteer_applications" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "helpTypes" TEXT[],
    "availableDays" TEXT[],
    "notes" TEXT,
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteer_applications_pkey" PRIMARY KEY ("id")
  );
END $$;
