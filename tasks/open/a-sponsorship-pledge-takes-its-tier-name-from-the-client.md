# A sponsorship pledge takes its tier name from the client

**Status:** ASSERTED · opened 2026-12-23 · read from the code, not reproduced

Issue #309 made the server name the tier of a general gift. The sponsorship lane still prefers the
name the caller posts: `createPetSponsorshipAction` in `src/actions/sponsorships.ts` reads
`validated.tierName?.trim() || tier?.name || "Custom Sponsorship"`. The schema caps it at 120
characters (`src/lib/validations/sponsorship.ts`), but it still reads as the shelter's own
allocation in the staff queue, on the receipt and in the emails.

It was left because #354 is changing that file.

**Settles when:** the server takes the name from `tierId` alone, as `submitDonationPledgeAction`
does, pinned by a test that posts a different name.
