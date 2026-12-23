# The pet card reads tags its own way

**Status:** open · opened 2026-12-23

Every reader that takes meaning from a pet's free-text tags now goes through
`src/lib/domain/petTags.ts`, except the gallery card. `PetCard.tsx` looks a tag's icon up in
`TAG_ICONS` by its trimmed, lower-cased text, so:

- "needs-socialising", "Needs Socializing" and "under_veterinary_care" keep a plain text chip where
  "Needs Socialising" and "Under Veterinary Care" get an icon.
- "House-Trained, Leash Trained" shows as one text chip on the card, while the pet page and the quick
  view show both trainings in the Training row.
- `tag.trim()` throws on a NULL tag. The database mapper now drops those, so only a pet held in the
  browser's own store could still bring one.

Found from the code while fixing #243, whose scope left components out.

**Settles when:** the card finds its icons by `petTagKey` and splits combined tags with
`petTagParts`, or the text chips are accepted as they are.
