# A decision email that fails is not reported, and its message is lost

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 11 of PR #334, read in the code

`updateApplicationStatus` in `src/actions/applications.ts` does not wait for the status email, and
`sendApplicationStatusUpdateEmail` answers `{ success: false }` rather than throwing. When the
provider refuses it, the audit log gains an EMAIL_FAILED entry without the message text and the
review dialog says the review was saved. The message to the applicant is not stored
(`tasks/decisions/2026-12-18-review-notes-are-internal.md`), so nothing is left to resend.

Not waiting for mail is how every action here sends it. Whether to keep the message, for which the
status change's audit entry is the cheap place, is the owner's open question.

**Settles when:** the reviewer is told the email failed while the text is still in front of them, or
the message is kept somewhere it can be resent from, or a decision accepts the loss.
