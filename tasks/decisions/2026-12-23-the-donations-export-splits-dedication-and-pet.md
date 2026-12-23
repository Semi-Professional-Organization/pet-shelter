# The donations export prints a dedication and a sponsored pet in two columns

**Decided:** 2026-12-23, approved by the owner with the plan for #190 · settles #310

This replaces "Known imprecision" in
`tasks/decisions/2026-11-11-a-donation-earmark-is-the-donors-note.md`. The rest of that entry stands:
a dedication is the donor's own note and is checked against no animal.

## Decision

- The last column of the donations CSV, `Dedication / Sponsored Pet`, becomes two:
  `Donor's Dedication (unchecked)` and `Sponsored Pet`. A row fills one of them at most. The columns
  before them keep their positions, so a sheet that reads those by position still works.
- `Donation` does not record which kind of receipt it is. The export reads the donations, then asks
  `pet_sponsorships` which of those receipt numbers belong to a sponsorship.
- If that second read fails, the export fails. An empty answer would print every sponsored animal as
  a donor's unchecked note.
- When the export falls back to the audit trail, the entry's entity decides.

## Why no column on `donations`

`donations` is append-only in production, so existing rows could not be given a value without lifting
the trigger. `PetSponsorship.receiptNumber` is unique and is written in the transaction that draws the
receipt, so it already answers the question for every row.

## What would reverse this

A sponsorship row that can be deleted, or can lose its receipt number: its receipt would then be
exported as a general gift. Nothing in `src/` does either today. A third kind of receipt would also
need its own answer.

One such kind is known. A wrong row in `donations` is corrected by a new row that offsets it, with its
own receipt number, which `pet_sponsorships` cannot hold. A correction of a sponsorship is therefore
exported as a general gift, with the animal under `Donor's Dedication (unchecked)`. The amounts and the
overall sum are right, but a sum by sponsored animal is not, until someone matches the two rows by
hand. No code writes such a row, so it takes an insert by the owner.
