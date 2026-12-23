# A gift can be recorded with a blank donor name

**Status:** ASSERTED · opened 2026-12-23 · found by the review of #475, read from the code

Two small faults, both reached only by a direct caller of the donation action, because the site's
form refuses a blank name:

- `donationPledgeSchema` (`src/lib/validations/donation.ts`) checks that the name has 2 characters
  before anything trims it. Two spaces pass, and the gift is stored with an empty name. The
  sponsorship schema trims first.
- A phone number or dedication that holds only invisible characters is kept, because `trim()` does
  not remove them. The plain-text half of the donation emails leaves such a field out, and the HTML
  half prints it empty.

**Settles when:** the donation schema trims the name before it checks the length, and a field that
holds only invisible characters is treated as absent, each pinned by a test.
