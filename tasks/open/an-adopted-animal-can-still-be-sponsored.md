# An adopted animal can still be sponsored

**Status:** open · opened 2026-12-23 · found while settling the pet status guards

`createPetSponsorshipAction` accepts a pledge for an animal of any status, and the profile of an
adopted animal shows "Sponsor Care". The card already offers nothing for an adopted animal. Seen in a
test: a pledge for an adopted animal succeeds.

The owner decided on 2026-12-23 that an adopted animal may not be sponsored, and that pending and
foster-only animals still may. It waits for pull request 354, which rewrites the same lines of the
profile. The server check and the profile's buttons must change together: checkout shows a payment QR
code before the server answers, so a refusal alone would reach a supporter who may have paid.

The profile offers sponsorship in four places: "Sponsor Care", "Sponsor anyway" once the care is fully
funded, and on the Support tab the link to the donation page and "Other Giving Options".

**Settles when:** the profile offers no sponsorship for an adopted animal, checkout refuses one, and a
test covers each.
