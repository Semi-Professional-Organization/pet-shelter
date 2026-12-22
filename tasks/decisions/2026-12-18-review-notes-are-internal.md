# Review notes are the reviewers' own, and never reach the applicant

**Decided:** 2026-12-18

The owner's choice on PR #334, 2026-12-18, made before merge ("fix it"). It settles the open
entry `tasks/open/review-notes-reach-the-applicant-as-public-notes.md`, deleted with this one,
which found two routes carrying an application's `adminReviewNotes` to the applicant. Both are
closed:

- **The decision email.** `updateApplicationStatus` handed `sendApplicationStatusUpdateEmail` the
  review dialog's notes box, which is pre-filled from the stored notes, whenever "notify
  applicant" was ticked. It now hands it only `applicantMessage`, a new optional field of
  `updateApplicationStatusSchema` (trimmed, at most 2000 characters), and nothing when that is
  empty. `src/lib/email.ts` shows it in every status's email, line breaks kept (review round 10:
  the Submitted email's HTML had left it out).
- **The tracking lookup.** `lookupApplicationStatusAction` answered with the notes as
  `publicNotes` until a meet and greet was written into them. That field is gone from the answer
  and from `PublicApplicationTrackingDTO`, and `publicNotesOf`, which chose it, is deleted. The
  DTO's comment, which said the notes were absent, is now true.

## What an applicant receives now

- **With a decision:** the status email as before, and under its existing heading the message a
  reviewer typed into the dialog's new "Message to the Applicant" box, if they typed one. The box
  is empty each time the dialog opens and disabled while the email box is unticked.
- **With a meet and greet:** the invitation, with its coordinator instructions, as before. The
  dialog now labels them "Sent Only in the Invitation Email", which they are. For an application whose meeting is recorded only
  in the notes (one from before the interview columns), the lookup still reads the latest meeting's
  date, time, format and place back (`readInterviewDetails`), and nothing else from the notes. It
  read the instructions back too until 2026-12-22; see below.
- **From the lookup:** status, milestones, the pet, the meeting and the home visit; no review
  notes.

The dialog's first box is relabelled "Internal Review Notes (Never Sent to Applicant)". It still
saves to `adminReviewNotes`, so the notes reviewers already keep are where they were.

## The tracker no longer repeats a meeting's instructions (2026-12-22)

Review round 9 of #334. The internal notes box is pre-filled with the meeting line last, so a
reviewer typing at its end wrote onto that line, and the anonymous tracker showed it as the
"Coordinator Note". Nothing stored separates the instructions from what was typed after them, so
the legacy reader now returns neither, as the `interviewAt` branch always has. The field, its
block on the tracking page and its two translations are deleted: nothing could fill them. The cost
is that an applicant whose meeting is only in the notes, and who lost the invitation or was never
sent one, no longer finds the instructions on the tracker.

## The applicant message is not stored

Not on the application and not in the audit log. The owner did not choose a place to keep it, and
the fix did not need one: the leak was the stored notes, and a message kept beside them is one
more column a later reader could hand back to the applicant. The cost is that the app keeps no
record of what an applicant was told in a decision email; the email provider's log is the only
copy. If that record is wanted, the cheap place is the details of the status change's audit
entry, not the review notes.

## Deliberately not done

- **No schema change and no migration.** Notes written before this, when the box's placeholder
  spoke of "remarks sent in the email update", stay as written. They are no longer sent; they are
  not scrubbed.
- **The email's first argument still carries the notes.** `updateApplicationStatus` passes the
  whole record, `adminReviewNotes` included, and the email reads none of it today. The brief kept
  `email.ts` and that record as they were; a template that one day reads the record's notes would
  reopen the email route. The tests pin the third argument, not the first.
- **The legacy meeting reader's edge.** Text a reviewer typed inside the meeting line's own
  brackets, in its location, is still shown as the location; text anywhere else is not.
- **The board's quick status dropdown** sends no notes and no message, and is unchanged.

Pinned by `tests/integration/reviewNotesStayWithTheReviewers.test.ts` (the email's third argument
and the whole lookup answer), the "decision dialog keeps review notes internal" cases in
`tests/components/ApplicationReviewControls.test.tsx`, and the whole-answer searches in
`tests/unit/applicationInterviewScheduling.test.ts` and
`tests/integration/db/applications.postgres.test.ts`.
