# Review notes reach the applicant, by the tracking lookup and the decision email

**Status:** ASSERTED · opened 2026-12-17 · read from the code while fixing #169 and #300; the
lookup half predates that work, which kept it as it was, and the email half grew with it

Two routes carry an application's review notes to the applicant. Neither has been decided as
meant to.

## 1. The tracking lookup

`lookupApplicationStatusAction` in `src/actions/applications.ts` answers anyone who holds an
application's reference code and email. Its `publicNotes` field is the application's
`adminReviewNotes`, withheld only once those notes hold a scheduled meet and greet
(`publicNotesOf`). So until a meeting is scheduled, whatever a reviewer has typed into the review
dialog's "Coordinator Review Remarks" box is sent to the applicant in the lookup's response, and
so is the note written when another applicant's approval closes the application. The fixture
`app-001` in `src/data/applications.json` shows the kind of text reviewers keep there: "Home
inspection verified. Secure gate, experienced adopters. Ready for pickup Saturday."

No component renders `publicNotes` today; it travels in the Server Action's response, which the
browser receives whole. The comment on `PublicApplicationTrackingDTO` in
`src/lib/validations/applicationTracking.ts` says the internal `adminReviewNotes` is deliberately
absent from it, which is not what the lookup does.

The #169 change switched this guard from `startsWith` to `includes`, so the lookup hands the
applicant what it did before the meeting was appended rather than replacing the notes.

## 2. The decision email

`updateApplicationStatus` sends the review dialog's remarks box to the applicant, under a heading
such as "Coordinator Remarks" (`sendApplicationStatusUpdateEmail` in `src/lib/email.ts`), whenever
a decision is saved
with "notify applicant" ticked, and the box is pre-filled from the stored notes. Before #169,
scheduling a meeting replaced the notes, so a later decision email carried only the meeting line.
Since the meeting is appended, it carries whatever reviewers wrote before the meeting, and one
line per meeting scheduled, earlier ones included, unless the reviewer edits the box first.

## The question

Whether a reviewer's notes are meant for the applicant is a product call. The remarks box's
placeholder speaks of "remarks sent in the email update", so some of the text is; a note like "the
landlord sounded hesitant" is not.

**Settles when:** either the applicant-facing text is separated from the reviewers' notes (a field
written for the applicant, or none), with the lookup and the email both reading only that, pinned
by tests that look an application up and save a decision on one with review notes and find none of
them sent; or a decision in `tasks/decisions/` records that review notes are applicant-facing, and
the DTO comment and the review dialog are changed to say so.
