# Hand-off: Better Auth step 4, password reset

**Status:** open · opened 2026-12-23

- **From session:** `4ea044fe-ad5a-4beb-b77d-eae81e1e0fd7`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `D:/Dev/Repos/pet-shelter/.claude/worktrees/deps-upgrade` on `feat/better-auth-sign-in` at `68000eeb`; 17 ahead and 0 behind `origin/main`; 4 uncommitted paths.
- **Context at hand-off:** 310K tokens on claude-opus-5-6.

## Decided
- The owner chose self-hosted Better Auth and approved the five steps on 2026-12-23: `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`, "Decisions".
- Steps 1 and 2 are merged (#377, #390). Step 3 is #408, ready for the owner. Its choices: `tasks/decisions/2026-12-23-staff-sessions-are-better-auths-behind-our-own-functions.md` and `tasks/decisions/2026-12-23-a-database-outage-closes-the-admin-area.md`.
- Our code writes the cookie and no `/api/auth/*` route is mounted, so the reset link and its page are ours.

## Open
- **The owner has not said to start step 4. Ask first.** Merging #408, any SQL on Preview or production, and any Vercel setting are also the owner's.
- Whether step 4 should also close the invited-then-suspended dead end in `tasks/open/staff-account-flows-with-no-way-forward.md`.
- Resend has no verified domain, so mail to anybody but the account's owner fails. A reset email needs one.
- Five comments that #408's review found false and that change no behaviour. Fix them with the first code change here: `src/proxy.ts` and `src/lib/security/adminSectionGate.ts` (a browser is redirected before it draws the 401 page), `tests/unit/softDeleteAndAuth.test.ts` (REAL_ADMIN), `tests/setup/authSession.ts` ("inert under a local mock", and 21 suites, not seventeen), `src/lib/server/auth.ts:26` (`dal.ts` calls it too).

## Next step
Check that #408 is merged and that both production backfills ran with no rows from `verify-backfill.sql`. Then ask the owner whether to start step 4.

## Paths
- Plan: `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`, "Step 4, password reset" and "What later steps and anybody changing sign-in must keep".
- Claim and kill conditions: `tasks/open/CLAIM-better-auth-migration.md`. Register step 4's before any check.
- Code: `src/lib/server/auth.ts`, `src/lib/security/session.ts`, `src/actions/auth.ts`, `src/actions/members.ts` (`acceptInvitation` writes both password places in one update, as a reset must), `src/lib/email.ts`.
- Tests to follow: `tests/integration/db/staffSignIn.postgres.test.ts`, `tests/unit/security/outageIsNotADenial.test.ts`.
- `scratch/better-auth/` in the `deps-upgrade` worktree holds the maps from the planning. It is gitignored and exists only there.

## Commands and results
- On #408's code: unit 3000, components 485, integration 245, `npm run test:db` 98, Playwright 31, `next build`. All 8 CI checks passed on `68000eeb`.
- Local Postgres for `test:db` and Playwright: the `embedded-postgres` package in a scratch folder. Send `pg_ctl start` output to a file, because piping it hangs the shell.

## Verified
- Observed: sign-in, an outage, recovery and sign-out in the production build in Chromium; the previous build signing in with a password chosen on the new one.
- Not run: anything on Vercel, Preview or production.

**Settles when:** the session that continues this work closes it and deletes this file.
