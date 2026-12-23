# Hand-off: Admin console family 189, plan waiting for the owner

**Status:** open · opened 2026-12-23

- **From session:** `801828db-db4d-4715-8ec7-a51fce8d6073`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `C:/Users/User/.t3/worktrees/pet-shelter/fix-admin-console-famil-1ee1923ff180ab43` on `fix/admin-console-family-189` at `a8cd1deb`; 0 ahead and 0 behind `origin/main`; 1 uncommitted paths.
- **Context at hand-off:** 331K tokens on claude-opus-5-6.

## Decided
- 2026-12-24: the owner agreed with all six recommendations and with building in a fresh thread. Their words: "agree with all recommendation. then merge and prune and archive this session". The planning thread read "then merge" as leave to merge PRs A to D once each is reviewed and green. It does not cover any other thread's pull request.
- The plan is the stream in `tasks/todo.md` headed "Admin console and staff accounts: the family under #189", committed on this branch. It travels with PR A. Its table says which sections are real, fixed or changed, with the evidence.
- Two corrections to the brief matter most: Save must stay enabled when no settings row exists yet, and the settings load omits the two volunteer links that Save writes.

## Open
- #474, #491 and #496 are open and overlap PR D: #491 refuses demo records in an outage. Read all three before D, and drop from D whatever they already do.
- #490 merged on 2026-12-24 and restyled the screens PRs A and B touch. The findings were read before it, so read each file again.
- PR D narrows the 2026-10-27 "display only" decision for the admin boards. Record that in a new file in `tasks/decisions/`.
- C: had 2.6 GB free and the CPU was at 100% on 2026-12-23. `npm ci` here was stopped at 30 minutes, and the partial copy was removed. This worktree has no `node_modules`.

## Next step
Run `git fetch` and `gh pr list --state open`, then build PR A, tests first.

## Paths
- Probe tests, to turn into the real ones: `scratch/admin-189/` in this worktree (gitignored). S4 passes: it was a wrong guess.
- PR A: `src/app/admin/settings/ShelterSettingsForm.tsx` (the load effect), `src/actions/settings.ts` (`HYDRATED_SETTING_KEYS`), `src/lib/server/settingsRepository.ts` (`getServerSettingsWithSource`), `src/components/admin/TransparencyEditor.tsx`, `src/components/admin/FaqDataTable.tsx` (`run`), `src/app/admin/invite/page.tsx`.
- PR C: `invitedBy` set and `lastLoginAt` null means never accepted. `activateInvitedMember` stamps `lastLoginAt` in the same write in every version of the file read.

## Commands and results
- `vitest run --project components` on the two component probes: 8 failed and 1 passed, then 3 failed. `--project unit` on the third: 6 failed. Every failure is a wanted behaviour that is missing.
- They ran through a temporary junction to another worktree's `node_modules` with the same lockfile and schema. The junction is removed.

## Verified
- Observed in tests: the rows of the plan's table that are not marked "read".
- Not run: a browser, Postgres, typecheck, lint, build.

**Settles when:** the session that continues this work closes it and deletes this file.
