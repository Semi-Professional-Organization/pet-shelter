# Hand-off: Review dialog batch C and D

**Status:** open · opened 2026-12-24

- **From session:** `6037da88-8efa-4619-9ce4-13adda9ee21c`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `C:/Users/User/.t3/worktrees/pet-shelter/fix-371-review-dialog-e7e15c771f113034` on `fix/371-review-dialog` at `24fe877a`; 11 ahead and 0 behind `origin/main`; 4 uncommitted paths.
- **Context at hand-off:** 303K tokens on claude-opus-5-6.

## Decided

- Batch C of #371 is built in pull request #517, branch `fix/371-review-dialog`. The rules are in the four `tasks/decisions/2026-12-24-*.md` files on that branch.
- The owner answered on 2026-12-24, "yes to all your recommendations": a second approval is refused only while the animal is Adopted; scheduling is refused only when the status changed; #445 is in batch C.
- #58 stays open: a person has to see step 4 light up on the live site.
- Nothing is merged. The owner gives the merge word.

## Open

- **Medium, not fixed.** The Home Visit tab hides the status, and recording a visit there refreshes the list. If the reviewer then opens the Schedule tab, a colleague's rejection is held as if seen. Fix: hold what was seen on opening either other tab, not only the Schedule tab. Test it first in `tests/components/ApplicationReviewControls.test.tsx`, beside "holds the status from when the Schedule tab was opened".
- **Medium, the owner's to accept or not.** `tasks/open/an-approval-given-again-after-a-return-is-refused.md`.
- Diogenes rechecked `24fe877a`: accept with reservations. It found the same Home Visit fault. The test must record a visit, move the list, and only then open the Schedule tab.
- **A weak test, Low.** In `tests/integration/aSaveIsRefusedWhenTheApplicationMoved.test.ts`, the home visit case of "is left alone after" says this instance's copy lacks the row, but `beforeEach` inserts it. Use an id the copy does not hold.
- Mediums per pass went 3, 1, 1, so work stopped to ask the owner, as the plan requires.
- The Lows are in `tasks/open/small-points-left-by-the-check-of-what-a-reviewer-saw.md`. Point 10's comment and validation text can go in with the Medium.
- Batch D (#363, #367) is not started. It gets its own branch from `main` and its own pull request; its checklist is at the top of `tasks/todo.md`. The point left in `small-points-left-by-the-applications-review-flow.md` touches the same files.

## Next step

With the owner's answer: write the failing test, make the fix, run the gates, push, and run code-review pass 4 on the new head. Then post it with open 0 if it is clean and the other Medium is accepted, mark #517 ready, and wait for the merge word.

## Paths

- `src/components/admin/ApplicationDetailDialog.tsx`: `holdSeen`, `showRefusal`, the three tab buttons.
- `src/lib/server/applicationRepository.ts`: `assertAsSeen`, `changeInDatabase`, `recordHomeVisitMilestone`, `deleteServerApplication`.
- `src/actions/applications.ts`: `refuseChange`.
- `tests/integration/aSaveIsRefusedWhenTheApplicationMoved.test.ts`, `tests/components/ApplicationReviewControls.test.tsx`.

## Commands and results

- At `24fe877a`: typecheck and lint pass; unit 3361, integration 354, components 642; `docs:check`, `api:check`, `api:test`, `arch:check`, the skills check and `npm run build` pass. Build needs three throwaway secrets inline.
- CI on `24fe877a`: every check passes, Postgres and Playwright included.
- Code review: pass 1 read `0c7907f3`, pass 2 `d4f60055`, pass 3 `24fe877a`. The status on the head says 2 open.
- `main` moves often. `tasks/todo.md` conflicts at its top each time: keep both streams.

## Verified

- The tests failed before the code: all together in CI at `0d1de8bf`, and each review fix locally.
- Not run: anything on the live site, and the Postgres suite locally. Port 5432 on this machine is another project's database.

**Settles when:** the session that continues this work closes it and deletes this file.
