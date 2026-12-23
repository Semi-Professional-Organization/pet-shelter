# How the pet pages show a combined or repeated tag has small gaps

**Status:** open · opened 2026-12-23 · from the last three reviews of the tag work in the family "Public pet
pages", all judged Low

1. **The profile and quick view still split a list with a "no" in front.** "No cats, dogs or kids,
   house trained" is one house icon and one whole chip on the gallery card. The views it opens show
   "No cats" and "dogs or kids" as two chips, so the second reads as a welcome. Their function is
   `tagsWithoutTraining` in `src/lib/domain/petTraining.ts`.
2. **Two spellings are still two icons.** "Needs Socialising" and "Needs Socializing" have different
   keys, so a pet with both shows the same icon twice.
3. **The later spelling names the icon.** A pet tagged "Good with Dogs" and "good_with_dogs" shows one
   icon, named "good_with_dogs", because `uniqueTags` in `PetCard.tsx` keeps the last value.
4. **A blank tag draws an empty chip** on the card. The admin form trims its input; an import may not.
5. **A test title is wrong.** `petTags.test.ts` says the mapper drops NULL tags "so no reader receives
   one from the database". Prisma refuses the row first
   (`tasks/open/one-null-tag-in-the-database-fails-every-catalogue-read.md`).
6. **Older streams in `tasks/todo.md` point at five entries that are now settled.** Their limits are in
   `tasks/decisions/2026-12-23-accepted-limits-of-the-public-pet-pages.md`.
7. **A training in the middle of a combined tag joins its neighbours.** "Good with dogs, house trained, not
   yet reliable" becomes the house icon and one chip "Good with dogs, not yet reliable" on the card, so
   the caution seems to be about dogs. Staff can avoid it with separate tags.
8. **A semicolon becomes a comma.** When the card takes a training out of a combined tag, it joins the
   rest with ", ", so "No cats; dogs OK; house trained" shows "No cats, dogs OK".

**Settles when:** the views and the card share one rule for a combined tag, which would settle points 1
to 4 together, and the title is corrected; or each is accepted and moved to `tasks/decisions/`.
