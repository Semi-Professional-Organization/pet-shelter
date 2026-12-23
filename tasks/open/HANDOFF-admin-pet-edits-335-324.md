# Hand-off: Admin pet edits 335 324

**Status:** open · opened 2026-12-23

- **From session:** `176b64ff-666e-4822-95fa-77b17dcb5fe4`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `C:/Users/User/.t3/worktrees/pet-shelter/fix-pet-edit-faults-18f612580cad570b` on `fix/pet-edit-faults` at `14b7da90`; 5 ahead and 0 behind `origin/main`; 2 uncommitted paths.
- **Context at hand-off:** 330K tokens on claude-opus-5-6.

## Decided
- The owner approved the plan on 2026-12-23: "yes approve all recommendation and do in fresh thread". It is the top stream of `tasks/todo.md`. Subagents and independent review are authorized. Do not merge without the owner's word.
- #307 is finished in `40e77b71`: the browser store, its three suites and the "Reset to 8 default" button are gone. Its open entry is deleted.
- #335, server design, chosen after reading every caller:
  - `Pet.updatedAt?: string` (ISO). `DbPetRecord.updatedAt?: Date | string`, set in `mapDbPetToPet` with `new Date(x).toISOString()`. The column is `TIMESTAMP(3)`, so a JS date holds it exactly.
  - `ExpectedPetState` becomes `{ status; updatedAt?: string | null }`. Key absent (a page open during the deploy): not checked. `null` (the row had no version, such as a bundled animal shown in an outage): refused when the stored pet has one. In `updatePet` compare the version before the status.
  - The refusal text is: "This animal was changed after you opened this form. Nothing was saved. Copy what you need, then close the form and open it again." A stale refusal from `updatePet` or `updatePetStatus` also returns `current: existing`. Without it the reopened form would show the old row and be refused until a reload.
  - `updateServerPet`: a full edit adds `updatedAt: new Date(previous.updatedAt)` to its `where` when the baseline has one, and takes the new version from the row `prisma.pet.update` returns (last item of `$transaction`). A status write changes from `updateMany` to `updateManyAndReturn` and returns the row it got back, with the kept history, because a status write is not version-checked and the row can hold another admin's newer text.
  - Keep the audit row's `after` as today (only what the write changed), and leave `updatedAt` out of `before` and `after`. `adminPetEditsReadTheDatabase.test.ts` pins the changed keys.
  - `archiveServerPet` returns `Pet | null` from its `update` with `include: PET_INCLUDE`. `insertServerPet` returns the pet with its version, or the admin's first edit of a new pet is refused.
  - `createPet`, `updatePet`, `updatePetStatus` and `toggleArchivePet` all return `data`. With no database, rows have no version and nothing is checked: mark it `ceiling:`.
- #335, client design (`src/hooks/usePetTableController.ts`):
  - An edit is no longer optimistic. `handleFormSubmit` awaits the server, the row then takes the server's whole copy (keep `applicationCount`), and only then are dropped photos deleted. A refusal throws, so the form stays open with its text. On success the handler does not close the form: the dialog closes itself, so a second form opened meanwhile survives.
  - A new pet stays optimistic and closes at once, as today: a retry after a lost answer would save it twice.
  - `trackWrite` settles with the server's copy when there is one (`data`, or `current` on a refusal), then re-applies the writes still pending. Always adopt the latest answer: Next sends server actions one at a time per client (`node_modules/next/dist/docs/app/guides/server-actions.md:28`). Do not order by `updatedAt`, since two servers' clocks can differ.
  - Edit is disabled while that row has a write in flight, a new row included. This needs state as well as the ref.
  - Set the table's banner on a refused edit too, for a form closed while it was saving, and clear it when a form opens. On a lost answer say the edit may or may not have been saved.
- #335, `PetFormDialog.tsx`, small: `saveFailed` becomes the message to show. Show the text of a small error class (planned home: `src/lib/domain/petEdit.ts`); any other error keeps today's generic sentence, which a test pins.
- #324: a decision entry, delete `tasks/open/upload-posts-are-not-replay-safe.md`, and point the C9 reason in `docs/architecture/api-conformance-exemptions.json` at the decision.

## Open
- Everything in #335 and #324. No #335 test or code is written yet.
- The Postgres cases go red and green in CI only. Port 5432 here is another project's, so never run `db:push:local`.
- Found, not filed yet: from the menu, the quiz's "Full Profile" and "Apply to Adopt" buttons only close the quiz, because `Navbar.tsx` passes neither handler (read from the code, not run). File it in `tasks/open/`, with the broken production upload.
- Before the merge the owner corrects the 8 fees and Daisy's description and rescue story in the admin. Check the live `/pets`, say so in the PR, and remind the owner.
- `main` moves often: merged three times today. `tasks/todo.md` conflicts each time and has CRLF lines that Git Bash's `sed` hides, so resolve it with Node and strip `\r`.
- Neighbours in shared files: `fix/pet-date-faults` (`petMappers.ts`, two date defaults in the form, and it edits the deleted #307 entry), #476 (`petMappers.ts` comment, `pets.postgres.test.ts`), #484, and #354 (form, table, profile).

## Next step
Write the failing #335 server tests in `tests/integration/adminPetEditsReadTheDatabase.test.ts`, on a double that holds one row and answers `findUnique`, `update` and `updateManyAndReturn` from it.

## Paths
- `src/actions/pets.ts`, `src/lib/server/petRepository.ts`, `src/lib/server/petMappers.ts`, `src/types/pet.ts`
- `src/hooks/usePetTableController.ts`, `src/components/admin/PetDataTable.tsx`, `src/components/admin/PetFormDialog.tsx`
- Doubles to change for `updateManyAndReturn` and for `toEqual({ success: true })`: `tests/integration/support/prismaDouble.ts`, `adminPetEditsReadTheDatabase.test.ts`, `adminPetWritesAreConfirmed.test.ts`, `auditLogFlush.test.ts`, `tests/unit/petHistory.test.ts`, `tests/integration/db/pets.postgres.test.ts`
- `tests/components/petTableControllerConfirmsWrites.test.ts` and `petTableControllerMergesEdits.test.ts` answer `{ success: true }` with no pet: they need the server's copy

## Commands and results
- The six profile and quiz tests failed first, showing bundled animals, and pass now. The "keep no copy there" table test failed on the old hook (`setItem` called) and passes now.
- `npm run typecheck` and `npm run docs:check` pass on the merged tree at `14b7da90`.
- Component suites touching the menu, gallery, profile, quiz and table pass, as do `petEdit`, `petAge`, `layerBoundaries` and `docReferences`. Use `--maxWorkers=2`: with the default, workers timed out on this busy machine and three files silently did not run while the exit code read 0 through a pipe.

## Verified
- #307 in jsdom only, not in a browser. Not run yet: the full unit, components and integration suites, `lint`, `api:check` and `build`.

**Settles when:** the session that continues this work closes it and deletes this file.
