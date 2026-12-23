# Applications are decided in the review dialog only

**Decided:** 2026-12-23

The status menu in each row of the applications board is gone. "Review" opens the dialog, and its
"Save Decision" button is the only way to change a status.

The menu saved as soon as its value changed. Choosing Approved there closed the animal's other
applications and emailed everyone, with no confirm step and no way to leave the email out, and some
browsers change a closed menu's value on each arrow key. The owner approved this order of work after
the design review of 2026-12-23. The cost is two more clicks for each change of status.

The menu never sent review notes, so a change of status kept whatever a colleague had saved. The
dialog does the same now: it sends the notes only when the reviewer changed them.

This replaces what `2026-12-23-an-approval-emails-the-applicants-it-closes.md` and
`2026-12-18-review-notes-are-internal.md` say of the table's status menu. The rest of both stands.

Pinned by "offers no way to change a status in the row itself" and "leaves the stored notes alone" in
`tests/components/ApplicationReviewControls.test.tsx`.
