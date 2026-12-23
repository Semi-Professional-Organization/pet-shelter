# A gift can be recorded with a blank donor name

**Status:** ASSERTED · opened 2026-12-23 · found by the review of #475, read from the code

Two small faults:

- `donationPledgeSchema` (`src/lib/validations/donation.ts`) checks that the name has 2 characters
  before anything trims it. Two spaces pass, and the gift is stored with an empty name. The
  sponsorship schema trims first. The site's form refuses a blank name, so only a direct caller of
  the action reaches this.
- A phone number or note that holds only invisible characters, such as a pasted zero-width space, is
  kept, because `trim()` does not remove them. The form does not stop it. The plain-text half of the
  acknowledgement leaves such a field out, and the HTML half prints it empty. The dedication is safe,
  because the schema already cleans it.

**Settles when:** the donation schema trims the name before it checks the length, and a field that
holds only invisible characters is treated as absent, each pinned by a test.
