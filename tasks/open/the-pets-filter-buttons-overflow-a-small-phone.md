# The pets filter buttons overflow a small phone

**Status:** open · opened 2026-12-23 · measured in Chromium at 320px, in Malay

`/pets` scrolls sideways: the page is 358px wide on a 320px screen, because "SEMUA", "ANJING" and
"KUCING" are in tracked capitals in one row (`src/components/features/pets/PetGallery.tsx`). The branch
that found it did not change that file: pull request #354 is changing it. Sentence case, as the other
buttons now have, probably makes the row fit.

**Settles when:** `/pets` has no sideways scrolling at 320px in both languages.
