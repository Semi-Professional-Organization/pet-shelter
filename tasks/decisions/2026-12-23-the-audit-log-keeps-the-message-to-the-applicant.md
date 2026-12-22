# The audit log keeps a copy of the message to the applicant

**Decided:** 2026-12-23

The owner's choice, reversing one section of `2026-12-18-review-notes-are-internal.md`, "The applicant
message is not stored". It settles `tasks/open/a-failed-decision-email-is-not-reported.md`, deleted
with this one: when the email provider refused a decision email, the message a reviewer had typed
existed nowhere.

`updateApplicationStatus` hands the message to `atomicUpdateApplicationStatus`, which writes it as
`applicantMessage` in the details of the decision's `APPLICATION_STATUS_*` entry, beside `notes`. It is
kept only when the email box is ticked: unticked, the applicant was to be told nothing.

- **Not on the application.** A message kept beside the review notes is one more column a later reader
  could show on the public tracker. The audit log has no public reader.
- **Who can read it:** members with VIEW_AUDIT_LOG, in the audit viewer and its CSV export. The same
  entry already held the review notes.
- **The entry says what was to be sent, not that it arrived.** A send the provider refused has its
  own EMAIL_FAILED entry for the same application; one cut off with the request, or never tried
  because the application could not be read, has neither that nor EMAIL_SENT
  (`tasks/open/application-emails-can-be-cut-off-with-the-request.md`). The dialog still
  reports only that the review was saved, and resending is by hand from the kept text.
- **Reading it back has limits**, recorded in
  `tasks/open/a-kept-applicant-message-is-hard-to-read-back.md`.
- **It outlives the application.** Deleting an application leaves its audit entries, as it always has
  for the review notes in them, so removing an applicant's data on request means redacting those
  entries by hand.
- **No backfill.** Messages sent before this are only in the email provider's log.

Pinned by `tests/integration/reviewNotesStayWithTheReviewers.test.ts`.
