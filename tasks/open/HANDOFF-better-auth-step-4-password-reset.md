# Hand-off: Better Auth step 4, password reset

**Status:** open · opened 2026-12-23

- **From session:** `4ea044fe-ad5a-4beb-b77d-eae81e1e0fd7`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `D:/Dev/Repos/pet-shelter/.claude/worktrees/deps-upgrade` on `feat/better-auth-sign-in` at `10300efd`; 18 ahead and 0 behind `origin/main`; 0 uncommitted paths.
- **Context at hand-off:** 272K tokens on claude-opus-5-6.

## Decided
- The owner chose self-hosted Better Auth and approved the five steps on 2026-12-23: `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`, "Decisions".
- Steps 1 and 2 are merged (#377, #390). Step 3 is #408, ready for the owner. Its choices: `tasks/decisions/2026-12-23-staff-sessions-are-better-auths-behind-our-own-functions.md` and `tasks/decisions/2026-12-23-a-database-outage-closes-the-admin-area.md`.
- Our code writes the cookie and no `/api/auth/*` route is mounted, so the reset link and its page are ours.
- The owner said "yes to both, start step 4 once #408 is merged" (2026-12-23): in a fresh thread, after the last production backfill. They also accepted that nobody read `package-lock.json` in #408.
- The owner said "skip the dashboard, stick with Resend" (2026-12-23): no `@better-auth/infra`, no `BETTER_AUTH_API_KEY`. Write it into the plan with step 4's first commit. Reasons: it needs the public auth route, its set-password command updates only `auth_accounts`, and staff names, emails and IP addresses would go to a third party.

## Open
- Merging any step 4 pull request, SQL on Preview or production, and any Vercel setting stay the owner's.
- Resend has no verified domain, and on 2026-12-23 the owner was not sure whether they have a domain. Step 4 can be built without one, and staff receive no reset email until one is verified.
- `EMAIL_FROM`, `SHELTER_NOTIFICATION_EMAIL` and `NEXT_PUBLIC_APP_URL` have to be set in Vercel Production. Without them emails use the defaults in `src/lib/email.ts` and `src/lib/appUrl.ts`. Whether they are set is unknown.
- The seeded demo accounts have to be suspended in production before any reset email can be sent. Their published passwords are refused there, but a reset link would set a new one.
- Do not ship step 4 before the owner confirms step 13 of the owner's guide (`scratch/better-auth/owner-guide.md`). The guide says why.
- The test email button in Settings sends from the settings table's `emailFrom`, and every other email from `EMAIL_FROM` (`src/actions/settings.ts:220`, `src/lib/email.ts:34`). So it can pass while real mail fails, or the other way round. Not filed yet: file it once in `tasks/open/`.
- Whether step 4 should also close the invited-then-suspended dead end in `tasks/open/staff-account-flows-with-no-way-forward.md`.
- Five comments that #408's review found false and that change no behaviour. Fix them with the first code change here: `src/proxy.ts` and `src/lib/security/adminSectionGate.ts` (a browser is redirected before it draws the 401 page), `tests/unit/softDeleteAndAuth.test.ts` (REAL_ADMIN), `tests/setup/authSession.ts` ("inert under a local mock", and 21 suites, not seventeen), `src/lib/server/auth.ts:26` (`dal.ts` calls it too).

## Next step
Check that #408 is merged and that the owner reported no rows from `verify-backfill.sql` after the new build went live. Then start step 4 in a fresh thread.

## Paths
- The owner's step-by-step guide, as sent: `scratch/better-auth/owner-guide.md` (gitignored, only in the `deps-upgrade` worktree).
- Plan: `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`, "Step 4, password reset" and "What later steps and anybody changing sign-in must keep".
- Claim and kill conditions: `tasks/open/CLAIM-better-auth-migration.md`. Register step 4's before any check.
- Code: `src/lib/server/auth.ts`, `src/lib/security/session.ts`, `src/actions/auth.ts`, `src/actions/members.ts` (`acceptInvitation` writes both password places in one update, as a reset must), `src/lib/email.ts`.
- Tests to follow: `tests/integration/db/staffSignIn.postgres.test.ts`, `tests/unit/security/outageIsNotADenial.test.ts`.
- `scratch/better-auth/` in the `deps-upgrade` worktree holds the maps from the planning. It is gitignored and exists only there.

## Commands and results
- On #408's code: unit 3000, components 485, integration 245, `npm run test:db` 98, Playwright 31, `next build`. All CI checks passed on `10300efd`.
- Local Postgres for `test:db` and Playwright: the `embedded-postgres` package in a scratch folder. Send `pg_ctl start` output to a file, because piping it hangs the shell.

## Verified
- Observed: sign-in, an outage, recovery and sign-out in the production build in Chromium; the previous build signing in with a password chosen on the new one.
- Not run: anything on Vercel, Preview or production.

**Settles when:** the session that continues this work closes it and deletes this file.
