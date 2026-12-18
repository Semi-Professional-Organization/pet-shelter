# Hand-off: Review notes stop reaching the applicant

**Status:** open · opened 2026-12-18

- **From session:** `f75c55df-1694-4555-b55f-bc728f0eb338`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `D:/Dev/Repos/pet-shelter/.claude/worktrees/urgent-applications` on `fix/urgent-applications-and-tracking` at `6fb2ba6e`; 19 ahead and 0 behind `origin/main`; 0 uncommitted paths. Note: origin/HEAD names origin/master: likely a clone from before the rename of master to main; see .github/CONTRIBUTING.md, "Clones made before the rename".
- **Context at hand-off:** 238K tokens on claude-opus-5-5.

## Decided

- Owner, 2026-12-18, on PR #334: "fix it" — reviewers' notes must stop reaching the applicant, on
  this branch, before merge. Asked to do it later (laptop shutting down), so nothing is built yet.
- Branch fix/urgent-applications-and-tracking at 6fb2ba6e: all CI green, MERGEABLE, review loop
  stopped at round 7 (every round re-raised this; it is now in scope by the owner's widening).
- Design (no schema change, no migration):
  1. Decision email: `updateApplicationStatusSchema` (src/lib/validations/application.ts:76) gains
     `applicantMessage: z.string().trim().max(2000).optional()`. `updateApplicationStatus`
     (src/actions/applications.ts ~373-420) passes ONLY `applicantMessage || undefined` as the
     third argument of `sendApplicationStatusUpdateEmail`, never `adminReviewNotes`.
     src/lib/email.ts needs no change (it uses only that third `notes` param: lines ~456/470/487/505).
  2. Review dialog (src/components/admin/ApplicationDetailDialog.tsx ~474-500): the existing box
     (id app-notes, prefilled from adminReviewNotes at :119) is relabelled as internal review notes,
     "never sent to the applicant"; a new empty "Message to the applicant" box sits under the
     notify checkbox, disabled when notify is off, emailed only, not stored. Wire through
     `onUpdateStatus(id, status, notes, notify, applicantMessage)` -> useApplicationTableController
     `handleUpdateStatusWithNotes` (~:142-147) -> `serverUpdateStatus({..., applicantMessage})`.
     The quick status dropdown sends no notes and stays as is.
  3. Tracking lookup: drop `publicNotes` from `PublicApplicationTrackingDTO`
     (src/lib/validations/applicationTracking.ts:49, and fix its comment at ~34-35), delete
     `publicNotesOf` (src/actions/applications.ts ~671) and its use at ~753; fix the comment at ~430.
     No component renders publicNotes. The Meet & Greet "Coordinator Instructions (Visible to
     Applicant)" path is applicant-facing by design and stays.

## Open

- Not decided by the owner: whether the applicant message should be kept anywhere (audit log
  details would be the cheap place). Default: not stored; say so in the PR body.
- After the fix: delete tasks/open/review-notes-reach-the-applicant-as-public-notes.md (its
  "Settles when" needs tests that look an application up and save a decision with review notes and
  find none sent); add tasks/decisions/2026-12-18-review-notes-are-internal.md; update
  tasks/decisions/2026-12-16-a-meet-and-greet-appends-to-the-review-notes.md (its includes() note
  no longer applies); update the PR body ("Before merging" section becomes done; scope widened by
  the owner, quote the date); update memory applications-batch-pr-334.

## Next step

Write the failing tests first: (a) tests/integration: updateApplicationStatus with
adminReviewNotes "Landlord sounded hesitant" and notify on -> the mocked
sendApplicationStatusUpdateEmail third arg does not contain it; with applicantMessage "See you
Saturday" -> it is exactly that. (b) lookup of an application with review notes ->
JSON.stringify(result) does not contain the notes. (c) component: dialog sends applicantMessage,
not the prefilled notes, to onUpdateStatus/serverUpdateStatus. Then the code. Existing tests that
mock the email: tests/integration/rbacAuthorization.test.ts, tests/integration/db/applications.postgres.test.ts,
tests/unit/email*.test.ts; publicNotes asserts at tests/unit/applicationInterviewScheduling.test.ts:161
and tests/integration/db/applications.postgres.test.ts:293.

## Paths

- src/actions/applications.ts, src/lib/validations/application.ts,
  src/lib/validations/applicationTracking.ts, src/components/admin/ApplicationDetailDialog.tsx,
  src/hooks/useApplicationTableController.ts, tests/components/ApplicationReviewControls.test.tsx
- e2e specs do not reference the remarks box label (grep e2e/ for Remarks/app-notes: none).

## Commands and results

- 6fb2ba6e: typecheck clean; lint 0 errors 15 warnings; docs:check OK; arch:check 0; test:all 197
  files 3310 pass 7 skipped; CI all green incl. Playwright and Strict persistence against Postgres.
- After the fix: same gates, then /code-review high 334 rounds until two consecutive have no
  in-scope correctness finding (owner's rule; round numbering continues at 8, so ASK the owner
  before running past round 8).

## Verified

Observed: the gates above on 6fb2ba6e. Not built or run: anything in this hand-off's design.
Not observed: the Home Visit step on the deployed tracking page.

**Settles when:** the session that continues this work closes it and deletes this file.
