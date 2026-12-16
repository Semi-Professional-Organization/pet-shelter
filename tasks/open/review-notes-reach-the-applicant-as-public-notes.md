# Review notes reach the applicant as the tracking lookup's public notes

**Status:** ASSERTED · opened 2026-12-17 · read from the code while fixing #169 and #300; it
predates that work, which kept it exactly as it was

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

The #169 change appended a scheduled meeting after the reviewers' notes instead of replacing them,
and switched the guard from `startsWith` to `includes` so that the applicant receives what they
received before: nothing once a meeting is in the notes. It did not decide whether review notes
should reach the applicant at all. That is a product call: the remarks box's placeholder speaks of
"remarks sent in the email update", so some of the text may be meant for the applicant.

**Settles when:** either the lookup stops sending review notes (an applicant-facing field written
for the purpose, or none), pinned by a test that looks up an application with review notes and
receives no `publicNotes`; or a decision in `tasks/decisions/` records that review notes are
applicant-facing, and the DTO comment and the review dialog are changed to say so.
