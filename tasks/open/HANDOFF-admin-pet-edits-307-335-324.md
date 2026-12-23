# Hand-off: Admin pet edits 307 335 324

**Status:** open · opened 2026-12-23

- **From session:** `921c3a1f-f3cd-4658-bbea-fe14636f11fc`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `C:/Users/User/.t3/worktrees/pet-shelter/fix-pet-edit-faults-18f612580cad570b` on `fix/pet-edit-faults` at `d4d42e6e`; 0 ahead and 2 behind `origin/main`; 2 uncommitted paths.
- **Context at hand-off:** 315K tokens on claude-opus-5-6.

## Decided
- The owner approved the plan on 2026-12-23: "yes approve all recommendation and do in fresh thread". The plan is the top stream of `tasks/todo.md` in this worktree, with the evidence.
- #307: delete the browser store. #335: refuse a stale edit whole, and keep the form open with its text. #324: record duplicates as acceptable. #308, #105 and #62 stay out.
- No migration is needed: `pets.updatedAt` exists and Prisma maintains it.
- For #335 a row must adopt the server's whole copy after each write. Adopting the version alone lets the next edit erase another admin's text (the plan says how).

## Open
- Before the merge, the owner corrects the 8 fees and Daisy's description and rescue story in the admin. Check the live `/pets` page, and remind the owner in the PR and before any merge.
- The merge itself waits for the owner's word.
- #335 has not been seen on a real Postgres, only on a Prisma double. CI's Postgres job is the first real check. Port 5432 on this machine is another project's Postgres, so never run `db:push:local` as written.
- `STORAGE_PROVIDER` in Vercel Production was not read. The code stores nothing on Vercel under any value.
- `fix/pet-date-faults` and `fix/public-pet-pages-186` had uncommitted code in some of the same files. Check both, and #354, before editing and again before the PR.

## Next step
Commit the plan, merge `origin/main` into this branch, load the `midwife` and `test-harness` skills, and write the first failing #307 test.

## Paths
- `src/lib/client/petStore.ts` and its four readers: `src/hooks/usePetTableController.ts`, `usePetDetailViewController.ts`, `usePetMatchQuizController.ts`, `usePetGalleryController.ts`
- The menu's quiz has no list of animals: `src/components/layout/Navbar.tsx:331`. `DonationWidget.tsx:130` shows the loading pattern to copy.
- `src/actions/pets.ts` (`staleScreenError`, `updatePet`), `src/lib/server/petRepository.ts` (`updateServerPet`, `archiveServerPet`), `src/lib/server/petMappers.ts`, `src/types/pet.ts`
- `src/components/admin/PetFormDialog.tsx`, `onSubmit` and the `saveFailed` block. It already stays open when `onSave` rejects. Keep the change small.
- `src/app/api/upload/route.ts`, `src/lib/storage/index.ts`, `docs/architecture/api-conformance-exemptions.json`

## Commands and results
- `npm ci` in this worktree: done (slow). `npx prisma generate`: done; run it again if the merge touches `prisma/`.
- Probe tests in the components, integration and unit tiers: 9 run, 9 failed as predicted, files deleted.
- Live pages `/pets` and `/pets/pet-001` to `pet-008` read with curl on 2026-12-23.

## Verified
- The faults above. No product code changed, and no gate was run beyond the docs checks on the plan.

**Settles when:** the session that continues this work closes it and deletes this file.
