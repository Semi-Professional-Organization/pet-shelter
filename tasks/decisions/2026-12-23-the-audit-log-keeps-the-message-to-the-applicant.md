# The audit log keeps a copy of the message to the applicant

**Decided:** 2026-12-23

The owner's choice, reversing one section of `2026-12-18-review-notes-are-internal.md`, "The applicant
message is not stored". It settles `tasks/open/a-failed-decision-email-is-not-reported.md`, deleted
with this one: when the email provider refused a decision email, the message a reviewer had typed
existed nowhere.

`updateApplicationStatus` hands the message to `atomicUpdateApplicationStatus`, which writes it as
`applicantMessage` in the details of the decision's `APPLICATION_STATUS_*` entry, beside `notes`. It is
kept only when an email is to be sent: with the email box unticked the applicant was told nothing.

- **Not on the application.** A message kept beside the review notes is one more column a later reader
  could show on the public tracker. The audit log has no public reader.
- **Who can read it:** members with VIEW_AUDIT_LOG, in the audit viewer and its CSV export. The same
  entry already held the review notes.
- **The entry says what was to be sent, not that it arrived.** A refused send has its own EMAIL_FAILED
  entry for the same application. The dialog still reports only that the review was saved, and
  resending is by hand from the kept text.
- **No backfill.** Messages sent before this are only in the email provider's log.

Pinned by `tests/integration/reviewNotesStayWithTheReviewers.test.ts`.
