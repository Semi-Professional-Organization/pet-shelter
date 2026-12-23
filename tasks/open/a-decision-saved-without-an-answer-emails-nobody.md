# A decision saved without an answer emails nobody

**Status:** ASSERTED · opened 2026-12-23 · raised by a code review, read in the code

If the connection to the database is lost after a decision is committed but before the answer comes
back, `updateApplicationStatus` in `src/actions/applications.ts` reports that it could not confirm
the save, and returns before it schedules any email. The reviewer reloads and finds the decision
saved. Saving it again counts as unchanged, so no email is due then either, unless they write a
message. The applicant is not told, nor are the applicants an approval closed.

**Settles when:** an unconfirmed save leaves its email owed (the board already keeps `emailOwed` for
a skipped one), or the reviewer is told that nobody was emailed, with a test.
