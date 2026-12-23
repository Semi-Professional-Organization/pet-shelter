# Reading pet tags by a shared key has limits the reviews found

**Status:** open · opened 2026-12-23 · from the reviews of PR #410, all judged Low

1. **A comma splits a qualified tag.** Combined tags are read part by part, so
   "House trained, not yet reliable" gives a Training row for house training, a chip
   "not yet reliable", and the first-time-owner score for a trained pet. A qualifier before the name
   ("Mostly house-trained") is still left alone. The same applies to "Needs Socialising" and
   "Under Veterinary Care".
2. **A search of several words matches across a tag's word boundaries.** The joined letters are
   looked for anywhere in the tag's key, so "is a" finds a pet tagged "Disabled" and "le o" finds
   "Gentle Old Boy". The search only widens. `petTagMatchesSearch` has no `ceiling:` comment for it.
3. **A NULL tag from the database is covered by a hand-built row only (ASSERTED).** The read mapper
   drops NULL and non-string tags, but no test writes a NULL array element to Postgres and reads it
   back. If Prisma fails while decoding such a row, the mapper never runs.
4. **Tests use plain separators.** No reader other than training has a test with an en dash or a
   zero-width character, so a private fold in one reader would pass.
5. **A comment in `PetCard.tsx` (lines 63-64) is now false.** It says the card shows the same icon,
   for the same spellings, as the Training row. The Training row now reads combined tags and the card
   does not. See `tasks/open/the-pet-card-reads-tags-its-own-way.md`.

Seen beside it and not checked further: the admin pet form gives every new pet the tag "Friendly"
(`PetFormDialog.tsx`), which the quiz rewards, and the sponsor view shows "Ongoing care" for any
medical note (`src/lib/domain/sponsorAccess.ts`), the misreading the quiz just stopped making. The
quiz itself scores the browser's pet list, not the database's; that is
`tasks/open/the-browser-pet-store-skips-a-database-only-pet.md`.

**Settles when:** each point is fixed with a test, or accepted and moved to `tasks/decisions/`.
