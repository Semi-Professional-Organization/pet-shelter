# A gallery card keeps the photo it mounted with when the pet's photo changes

**Status:** ASSERTED · opened 2026-12-23

`PetCard` copies the photo into state once, with `useState(pet.image || FALLBACK_PET_IMAGE)`, and the
gallery keys each card by pet id. If the same pet arrives with a different `image` while its card
stays mounted, for example when the pet list is replaced after the first render, the card would go on
showing the old photo, and the quick view (which now reads `pet.image` directly) would show the new
one. Found by reading the code while fixing the quick view's photo (#244). Never reproduced.

**Settles when:** the card derives its source from `pet.image` and remembers only a source that
failed, as `PetDetailDialog` does, with a test that changes the photo of a mounted card; or it is
shown that a mounted card can never receive a new photo.
