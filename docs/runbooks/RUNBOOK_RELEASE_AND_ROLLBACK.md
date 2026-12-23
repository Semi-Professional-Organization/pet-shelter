# Release & Rollback Runbook

How a change gets tested before production, and how to undo it when production breaks.

**The governing fact:** Vercel can undo code in one click. Nothing undoes the database. Every
rule below exists so that a code rollback is always safe to press.

Decided 2026-10-28: no long-lived `dev` or `staging` branches. `main` is production, and every
pull request's Preview deployment is its staging copy.

---

## 1. Before merge: the Preview deployment is staging

Every PR gets a Preview deployment, linked from the PR. Click through the change there, not just CI.

A preview is only safe to click through if it cannot touch production data. Check once, and again
whenever anyone edits Vercel's environment variables:

1. Vercel → Project → Settings → Environment Variables → reveal `DATABASE_URL` for **Preview**.
2. Its host must be a **separate Neon branch**, not the production branch's host. If they match,
   every preview writes real applications, donations and staff edits into production.
3. `RESEND_API_KEY` must be **absent** in Preview, so previews never email real people.

The full Preview variable list is in
[RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md §2](RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md#preview).

The preview's Neon branch is a copy of production from the moment it was created and does not
follow later migrations. Before testing a PR that needs a new schema, run that PR's
`migration.sql` on the preview branch in the Neon SQL Editor (the same steps §3 step 3 uses on a
throwaway branch, but keep this branch), or reset the branch from production in the Neon Console
(Branches → the preview branch → **Reset from parent**).

---

## 2. After merge: rolling back code

Vercel → Project → production deployment tile → **Instant Rollback** → confirm.

- **Hobby plan:** you can only go back to the deployment immediately before the current one.
  Rolling back twice in a row is not possible.
- **The project's environment variables do not change.** The deployment you go back to runs with the
  values it was built with, whatever the settings say now. If the break came from a variable change,
  fix the variable and redeploy instead.
- **Going back to a build from before #377 brings back a way in.** Those builds accept the retired
  `admin_session` cookie, with the key they were built with. Go forward again as soon as you can
  ([RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md §1](RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md#1-which-failures-are-loud-and-which-are-silent)).
- **Going back to a build from before staff sessions moved to `auth_sessions`** (December 2026) signs
  the staff out once. They sign in again with the same password. Before going forward again, run
  `DELETE FROM "public"."auth_sessions";` or somebody who signed out on the old build is signed in
  again. Then run `prisma/migrations/manual/20261223_better_auth/backfill.sql`, and once more when the
  new build is live; its header says why.
- **Auto-deploy pauses after a rollback.** New merges to `main` build but do not go live until
  someone clicks **Undo Rollback** on the same tile (or runs `vercel promote <url>`). Undo it as
  soon as the fix is merged, or the next several merges silently never reach users.

---

## 3. Shipping a migration so that rollback stays safe

Schema changes already ship as hand-written additive SQL under `prisma/migrations/manual/`
(`tasks/lessons/2026-09-03-schema-changes-ship-as-additive-sql-here-never-as-db-push.md`). The
order below is what keeps §2 safe.

1. **Expand, then contract, in separate PRs.** The first migration only adds (columns, tables,
   enum values). The code that stops using the old shape merges next. A drop or rename ships in a
   later `_contract` migration, after production has run the new code without trouble. The
   `20260922_pets_birth_date` / `20260922_pets_birth_date_contract` pair is the worked example.
   This is what lets the old deployment run on the new schema when you roll back.

   **Except a new enum value that the new code writes.** Adding the value is additive, but once
   the new code has stored it, an older build's Prisma client throws on every read whose result
   includes it, so the old deployment does not run cleanly on the new data. Such a migration
   ships a `rollback.sql` that moves those rows to a value every build knows, and a code rollback
   is safe only once it has run: before the older build is promoted, and again once that build is
   live, to catch rows the new code wrote in between. `20261216_staff_access_requests` (#322:
   `PENDING` and `REJECTED` on `UserStatus`) is the worked example; its `rollback.sql` header
   names what breaks.

   **A new `users` column has to be in production before the code that adds it** to
   `prisma/schema.prisma`, even if nothing uses the column yet. Staff sign-in and every session check
   read all the `users` columns that file lists. If the code goes first, nobody can sign in and the
   admin area closes until the column is there.
2. **Rehearse** where a `rehearse.mjs` exists (embedded Postgres, never production).
3. **Try it on real data.** Neon Console → Branches → **Create branch** from `production`, at the
   current point in time. Run `migration.sql` in the SQL Editor on that branch, check the result,
   then delete the branch. The Free plan allows 10 branches per project.
4. **Snapshot production.** Neon Console → `production` branch → Backup & Restore →
   **Create snapshot**. The Free plan keeps **one** manual snapshot, so delete the previous one
   first. Do not skip this: the Free plan's own restore history only reaches back **6 hours**.
5. **Apply** `migration.sql` to `production` in the SQL Editor.
6. **Merge** the PR that needs the schema, then verify the deploy (
   [RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md §3](RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md#3-verifying-a-deployment-actually-read-the-database)).

---

## 4. Rolling back the database

Try these in order and stop at the first one that works:

1. **Do nothing to the database.** If the migration was additive (§3 step 1), roll back the code
   (§2) and leave the new columns in place, unused. **Not if it added an enum value the new code
   writes** (§3 step 1's exception): then step 2 is required, before the code rollback and again
   once the older build is live. Do not judge that step 1 worked by signing in: after
   `20261216_staff_access_requests`, sign-in keeps working while the Members page fails with
   "Could not reach the staff database" until its `rollback.sql` has run.
2. **`rollback.sql`** beside the migration, if it has one. Read its header first: a rollback for a
   dropped column cannot bring back the data
   (`tasks/lessons/2026-09-22-a-rollback-file-for-a-drop-column-is-fiction-unless-something-kept-the.md`).
3. **Restore the snapshot** from §3 step 4: Backup & Restore → the snapshot → **Restore →
   One-step restore**. The connection string stays the same, so Vercel needs no change.
   **This discards every write since the snapshot,** including donations, applications and admin
   edits. Note what was written in that window before you press it, and use this only when 1 and 2
   cannot work.

---

## 5. When to revisit

Revisit this setup if any of these becomes true: the team needs a fixed staging URL that clients
or shelter staff can click (map a domain to a `staging` branch, available on Hobby), you need to
roll back further than one deployment, or you move to Vercel Pro (named staging environment, roll
back to any production deployment). Vercel Hobby only deploys **public** repositories owned by a
GitHub organisation, so keep the repository public if it moves to one.
