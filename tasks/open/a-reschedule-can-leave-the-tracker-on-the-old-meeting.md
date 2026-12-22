# A reschedule whose milestone write fails leaves the tracker on the old meeting

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

`scheduleApplicationInterview` in `src/actions/applications.ts` commits the meeting to the review
notes, then writes the interview columns with `recordApplicationMilestones`, and ignores its
`false`. If that second write fails outside strict persistence, the action reports success and the
invitation names the new time, while the public tracker, which prefers `interviewAt`, shows the old
one. Under strict persistence the failure throws, so the reviewer sees an error although the notes
were already written.

`main` has the same two writes. Joining them needs the columns written in the status transaction.

**Settles when:** the notes and the interview columns are written in one transaction, or a failed
milestone write is reported to the reviewer, with a test that fails the second write.
