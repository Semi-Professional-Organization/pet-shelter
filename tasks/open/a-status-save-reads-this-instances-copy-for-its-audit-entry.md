# A status save reads this instance's copy of the application for its audit entry

**Status:** ASSERTED · opened 2026-12-23 · raised by the review of PR #441, read in the code

After its transaction commits, `atomicUpdateApplicationStatus` in
`src/lib/server/applicationRepository.ts` takes `currentApp` from the in-memory mirror and reads the
old status for the audit entry, the applicant's name for the adoption audit entry, and the key that
tells the approved applicant's own duplicates from other applicants, all from that copy. The mirror
is rebuilt from the database's row only when it did not hold the application at all.

So on an instance whose copy is older than the row, the audit entry can name a status the database
never moved from. Nothing in the app edits an applicant's name or address after sending today, so
the name and the key differ only after a change made outside the app.

PR #441 took the decision email's recipient from the transaction's row; these other readers were
older and left alone.

Smaller points from the same review:

- No server-side test saves with `emailOwed` set any more. PR #441 removed the two that did, with
  the warning they tested. Deleting the clause from `updateApplicationStatus` leaves every
  integration test passing, and an applicant an approval closed without emailing would then never
  be told.
- The recipient is taken through `mapDbApplicationToRecord`, which also converts the row's dates
  and would throw on an invalid one, after the save has committed. Real rows cannot have one.
  `toClosedApplication` picks the same five fields without the dates.

- `application` is optional in what the save returns, and the action sends nothing, silently, if a
  successful save ever came back without it. The one success path always sets it.
- Comments in `src/hooks/useApplicationTableController.ts` and
  `src/components/admin/ApplicationDetailDialog.tsx` still describe a `warning` that
  `updateApplicationStatus` no longer returns. They go when the board's banner does.

**Settles when:** with a database, everything the save reports is read from the transaction's row,
with a test where the mirror and the row disagree; or a decision records why the mirror is enough.
