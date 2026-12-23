# A combined pet tag is read part by part

**Decided:** 2026-12-23 · replaces one rule in
`2026-10-30-pet-training-row-shows-only-recorded-training.md`

That decision left a combined tag such as "House-Trained, Leash Trained" unmatched rather than guess
at it. The owner approved the opposite on 2026-12-23 (#243): one tag holding several, separated by
commas or semicolons, gives every training it names. The parts that are not training stay as chips.
A tag that names no training is shown exactly as typed.

No guess is involved: each part must still spell a known tag on its own. "Mostly house-trained" and
"House trained?" match nothing, as before.

The foster tag and the match quiz read tags the same way, through `src/lib/domain/petTags.ts`. Reading
combined tags for training only would have brought back the defect #243 reported, one tag understood
two ways.

**Known limit.** Each part is read alone, so "Not House-Trained, Leash Trained" records leash training
even if the "not" was meant for both. The "Not House-Trained" part still shows as a chip.

Pinned by `tests/unit/petTraining.test.ts` and `tests/unit/petTags.test.ts`.
