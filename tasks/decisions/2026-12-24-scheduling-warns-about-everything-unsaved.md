# Scheduling a meet and greet warns about everything unsaved, not only the notes

**Decided:** 2026-12-24 · closes #388 · amends `2026-12-23-scheduling-warns-about-unsaved-review-notes.md`

A status picked, or a message to the applicant typed, on the Review tab was still dropped without a word.
The Schedule tab's warning now names each of the three that is unsaved. It still warns and does not
block, and still does not save them: the reasons in the earlier decision hold.

Pinned by "names each thing entered and not saved" in `tests/components/ApplicationReviewControls.test.tsx`.
