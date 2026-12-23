# Scheduling a meet and greet warns about unsaved review notes, and does not save them

**Decided:** 2026-12-23 · amended by `2026-12-24-scheduling-warns-about-everything-unsaved.md`

Notes typed on the Review tab and not saved were lost without a word when a meet and greet was
scheduled (#362). The entry allowed keeping them or warning first. The Schedule tab now shows a
warning above its button while such notes exist, saying to save them on the Review tab first.

Warning was the smaller safe choice:

- **Leaving the dialog open is not safe.** Scheduling appends the meeting to the stored notes, so the
  next save would write the text typed before it over that line.
- **Saving the typed notes with the meeting** needs a new field on the scheduling action and a write
  that replaces and appends at once. It would also store text the reviewer had not chosen to save,
  over whatever another reviewer wrote since the dialog opened (#364).

It warns and does not block: a reviewer may mean to drop the notes. It covers the notes only. A status
or a message to the applicant chosen on the Review tab and not saved is dropped as before.

Pinned by a case in `tests/components/ApplicationReviewControls.test.tsx`.
