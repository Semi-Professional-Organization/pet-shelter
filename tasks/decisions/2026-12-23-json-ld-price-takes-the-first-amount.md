# The structured-data price is the first amount in the fee text, and no amount means no offer

**Decided:** 2026-12-23, by the owner (#64).

`adoptionFee` is free text, and the pet profile's JSON-LD built `offers.price` by deleting every
non-digit, so "RM 150.00" advertised 15000. `parseAdoptionFee` (`src/lib/domain/adoptionFee.ts`)
now reads it:

- text containing "free", in any case, gives "0", as before;
- otherwise the first amount, with its decimals: "RM 150 (2 cats)" gives "150", "RM 80–120" gives
  "80", "RM 1,500.00" gives "1500.00" (a comma before exactly three digits separates thousands);
- text with no number and no "free" gives nothing, and the page leaves `offers` out of the JSON-LD
  rather than advertise a price of 0.

**Rejected:** a structured fee field on the pet form. It removes the guessing, but it is a schema and
pet-form change that belongs to another issue family. It is the upgrade path.

**Limits**, all of them the price of reading prose:

- A range advertises its lower end.
- A count written before the fee wins: "2 cats for RM 150" reads as 2.
- A priced fee that mentions "free" ("RM 50, free vaccination") reads as 0.
- A space or a decimal comma inside an amount is not understood: "RM 1 500" reads as 1, and
  "RM 150,50" as 150.

Only the structured data uses this. The quick view, the profile and the adoption wizard still show
the text staff typed, or their own "Free (RM 0)" wording.

Pinned by `tests/unit/pets/adoptionFee.test.ts`.
