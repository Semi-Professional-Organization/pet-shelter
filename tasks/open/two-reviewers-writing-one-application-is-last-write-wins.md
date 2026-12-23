# Two reviewers writing one application at once is last-write-wins on its notes

**Status:** ASSERTED · opened 2026-12-18 · raised by review round 3 of PR #334, reasoned from the
code, not reproduced

`atomicUpdateApplicationStatus` in `src/lib/server/applicationRepository.ts` reads the application
inside its transaction, builds the review notes it will write, then writes them with an
`updateMany` whose guard is `{ id, status: oldStatus }` (around line 474). The guard catches a
status that moved between the read and the write. It does not compare the notes. Postgres runs at
READ COMMITTED, so a second transaction that changed only the notes in that window goes unnoticed,
and the first one's write replaces it.

Two cases, for an application left in the same status:

- Reviewer A schedules a meet and greet, which appends a meeting line to the notes N it read.
  Reviewer B saves the review tab at the same moment with notes N2. If B commits first, A writes
  N plus the meeting line, and N2 is gone.
- Two reviewers schedule a meeting at once. The second writes N plus its own meeting line, and the
  first meeting line is gone.

This is not new with PR #334. Before it, scheduling replaced the notes with the meeting line, so
the first case lost N2 on `main` too, and the second lost both N and the first meeting line. The
append loses no more than the replacement did. The review tab adds a slower window of the same
kind: it is pre-filled from the board's copy of the notes, and a reviewer who changes them sends the
whole box back, which replaces anything written since that copy was loaded. Since 2026-12-23 notes
the reviewer left alone are not sent, so a change of status alone keeps the stored ones.

The status has the same shape (review round 11 of PR #334, read in the code; `main` does the same).
A save guards on the status its transaction reads, not on the one the reviewer saw, and both
APPROVED and REJECTED may legally return to UNDER_REVIEW. So a decision made in another session is
undone, without a refusal, by:

- a reviewer whose board still says Under Review, saving only a note: the dialog always sends a
  status, and the board refreshes only after its own browser's actions;
- a meet and greet scheduled while the decision commits: `scheduleApplicationInterview` picks the
  status from a read made before the transaction.

Within one board the dialog follows the server: a status the reviewer has not touched moves with the
list, and the save sends what is shown. It moves without a notice, so a message typed for the old
status can go out with the new one if the reviewer does not look again (review round 16). A notice
belongs with the refusal below.

The same shape for animals was settled by refusing an edit of an older copy:
`tasks/decisions/2026-12-23-an-edit-of-an-older-copy-is-refused.md`.

**Settles when:** a write to an application's notes is refused, or merged, when the notes changed
since the copy it was built from. For example, the guard also compares the notes the transaction
read, an append is done in SQL, or the dialog sends the notes it was opened with and the server
refuses a mismatch; and the same holds for a status that is not the one the reviewer saw. The refusal is shown to the reviewer, and a test runs two writes against one
row and finds neither lost nor silently replaced. Or a decision in `tasks/decisions/` accepts
last-write-wins for application notes, with the reason.
