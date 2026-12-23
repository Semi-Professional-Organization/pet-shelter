# Hand-off: Remove the Google Form links 265

**Status:** open · opened 2026-12-24

- **From session:** `9c28df64-5c1f-4fd7-b87b-f89693e7eff0`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `C:/Users/User/.t3/worktrees/pet-shelter/chore-remove-volunteer--ff54e12cfddd71f0` on `chore/remove-volunteer-google-form-265` at `42beec48`; 1 ahead and 1 behind `origin/main`; 3 uncommitted paths.
- **Context at hand-off:** 322K tokens on claude-opus-5-6.

## Decided
The owner agreed with every recommendation in the plan on 2026-12-24: build after #473 is live, one pull request,
the drop run by hand later by the owner with a snapshot, old links not kept, build in a fresh thread. Two
independent reviews of the plan are done; the last verdict is accept with reservations, and those are fixed.
Not approved yet: merging the code, or running anything on production.
## Open
The owner's query (step 0), which database Vercel previews use, and whether the coordinator ever used a Google
Form. A real link stops the build's merge (K1, K7).
## Next step
Check that #473 is merged and live. Then cut a new branch from main, redo the two searches in the plan, check the
open pull requests, and write the failing tests.
## Paths
tasks/todo.md, stream "Remove the Google Form settings: #265" (plan, SQL, the list of who owes what).
tasks/open/CLAIM-remove-volunteer-google-form-columns.md (kill conditions).
prisma/migrations/manual/20261105_drop_receipt_tax_columns/ (precedent).
src/lib/server/settingsRepository.ts, src/actions/settings.ts, src/app/admin/settings/ShelterSettingsForm.tsx.
## Commands and results
Draft SQL rehearsal in memory on pglite: 16 checks passed, on a cut-down table. The SQL is whole in the plan; the
rehearsal script was a throwaway and has to be written again as rehearse.mjs.
## Verified
The reader lists on main 1da17bef and on a trial merge of #473 at 51e2f2ac. Not run: any test suite, the SQL on
the full schema or through Prisma, anything against production.

**Settles when:** the session that continues this work closes it and deletes this file.
