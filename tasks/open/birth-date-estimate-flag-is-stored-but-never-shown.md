# The birth-date estimate flag is stored but never shown

**Status:** open · opened 2026-09-22 · found by review of the birth-date branch

`birthDateIsEstimate` is now a real, operator-settable field. The pet form offers it as
"Estimated — exact date unknown", it defaults to true, it survives validation, both write paths
carry it, and the production migration stamps `true` on every backfilled row — correctly, since a
date derived from `intakeDate − age` is an estimate by construction.

Nothing reads it. A grep across `src/` finds it only in `src/lib/validations/pet.ts`,
`src/lib/server/petMappers.ts`, `src/actions/pets.ts`, `src/lib/client/petStore.ts` and
`src/components/admin/PetFormDialog.tsx` — the schema, the mappers, the two writers and the form
itself. No card, no detail view, no table, no export consults it.

So an operator who unchecks the box to record a birthday they actually know sees no difference
anywhere on the site, and a visitor cannot tell "2 years" (measured from a vet's estimate at
intake) from "2 years" (measured from a date on a surrender form). The flag is honest in the
database and invisible everywhere it would matter.

This was a deliberate stopping point, not an oversight: displaying it touches `PetCard`,
`PetDetailDialog`, `PetDetailView`, `PetChooserCarousel`, `PetMatchQuiz`, `PetDataTable` and the
CSV export, and it needs a Malay string for every English one it adds. The public pages show the age
in the reader's language through `petAgeLabel` since 2026-12-23, so that is the place to add it.

The cheapest honest version is probably a prefix on the derived age — "~2 years" / "±2 tahun" —
resolved at render in `petAgeLabel`.

**Settles when:** the estimate flag changes what a visitor sees for at least the pet card and the
detail view, in both locales — or someone decides that an estimated age and a known one should
read identically in public, and writes that down here.
