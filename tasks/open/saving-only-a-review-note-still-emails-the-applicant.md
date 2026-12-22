# Saving only a review note still emails the applicant a status update

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

`updateApplicationStatus` in `src/actions/applications.ts` sends the status email whenever
`notifyApplicant` is not false. It does not compare the old status with the new one, and the review
dialog ticks the box by default. A reviewer who adds an internal note to an application approved
last month, and leaves the box ticked, sends "Application Approved!" a second time; on a rejected
one, a second rejection.

`main` did the same. PR #334 stopped the email carrying the note, which leaves less reason to
expect one. When to email is a product choice: skip it when the status is unchanged and no message
was written, or untick the box until one of them changes.

**Settles when:** a save that changes neither the status nor the message sends no email, or a
decision records that it should.
