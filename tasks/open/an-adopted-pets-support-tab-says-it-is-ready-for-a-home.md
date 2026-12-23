# An adopted pet's Support tab says it is ready for a home

**Status:** open · opened 2026-12-24 · found by the second review of PR #492; confirmed by reading the code

On a pet's own page, the Support tab has one text for every animal that is not in rehabilitation or open
to foster only: "{name} is medically cleared and ready to join a loving permanent household." An Adopted
animal gets it too, above a disabled button that reads "Adoption Pending". The button at the top of the
page has the same label for it (`src/components/features/pets/PetDetailView.tsx`). A Pending animal gets
the same text, where only the button is right.

Nobody can apply: the button is disabled and the server refuses.

**Settles when:** an Adopted animal's page says it has gone home, and neither button calls it pending.
