# A decision saved without an answer emails nobody and is not audited

**Status:** ASSERTED · opened 2026-12-23 · raised by a code review, read in the code

If the connection to the database is lost after a status save is committed but before the answer
comes back, `atomicUpdateApplicationStatus` in `src/lib/server/applicationRepository.ts` reports that
it could not confirm the save. Everything that follows a save is skipped:

- The audit entries: who decided, the animal marked adopted, the applications an approval closed.
- The emails to the applicant and to the applicants an approval closed. The reviewer checks and
  finds the decision saved. Saving it again counts as unchanged, so no email is due then either,
  unless they write a message.
- For a meet and greet, the interview date the applicant's tracking page shows, and the invitation.
  The meeting is already in the review notes, so it looks booked; scheduling it again adds a second
  note.

When it is the server's answer to the browser that is lost, those steps have run, but the board shows
the browser's own error text, which does not say that the decision may have been saved.

**Settles when:** an unconfirmed save is checked against the database and its audit entries, emails
and interview date are completed, or the reviewer is told exactly what was not done, with a test.
