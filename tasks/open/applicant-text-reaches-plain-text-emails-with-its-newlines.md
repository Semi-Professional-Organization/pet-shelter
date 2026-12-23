# Applicant and sponsor text reaches other plain-text emails with its newlines

**Status:** ASSERTED · opened 2026-12-23 · read from `src/lib/email.ts`, not reproduced

Issue #311 put every value a supporter types on one line in the three donation emails, with
`toSingleLine` (`src/lib/domain/donationPledge.ts`). Other mails still print typed text as it came:

- `sendStaffApplicationAlert` prints the applicant's name, address and notes, so a newline can start
  a line such as `Phone:` in the mail that staff read.
- `sendApplicationConfirmationEmail`, `sendApplicationStatusUpdateEmail` and
  `sendInterviewInvitationEmail` print the applicant's name. The first two also print the phone number,
  the second only in its "under review" text.
- `sendCaretakerQuestionEmail` and `sendPetPhotoUpdateEmail` print the sponsor's name.

An applicant's notes and a caretaker question can be several lines on purpose. Joining those lines
would lose the writer's paragraphs, so those two need a quoted block rather than this helper.

**Settles when:** each one-line value in these mails goes through `toSingleLine`, and each longer
text cannot be read as a field of the mail, pinned by a test like
`tests/unit/donationEmailsKeepDonorTextOnOneLine.test.ts`.
