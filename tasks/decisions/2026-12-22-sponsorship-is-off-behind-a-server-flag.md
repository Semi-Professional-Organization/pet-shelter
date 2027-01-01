# Sponsorship is off behind a server flag

**Decided:** 2026-12-22 (#338)

Pet sponsorship is switched off. It stays off unless the server variable
`SPONSORSHIP_ENABLED` is exactly `"true"`, read through `isSponsorshipEnabled()` in
`src/lib/sponsorshipFlag.ts`. Nothing was deleted: the `Sponsor` and `PetSponsorship` tables,
their migrations, the ledger, the portal and every sponsorship component are still in the
tree and still tested.

## What the flag does while off

- **Routes return 404.** `/sponsors`, `/sponsor/login`, `/sponsor/dashboard` and
  `/sponsor/certificate` call `notFound()` before any cookie or database read. Their metadata
  comes from `generateMetadata`, so no sponsor title reaches the 404 page. A request to
  `/api/sponsor/pet-media/[petId]` gets a 404 problem document.
- **The public and sponsor Server Actions refuse every call.** Each returns its usual refusal
  shape, with `SPONSORSHIP_DISABLED_ERROR` as the message:
  - in `src/actions/sponsors.ts`: register, login, wall preference, dashboard, cancel pledge,
    caretaker question. Logout is left open, because signing out only removes a credential
  - in `src/actions/sponsorships.ts`: `createPetSponsorshipAction`, and
    `getPetSponsorshipSummaryAction`, which returns an empty summary. The checkout alone refuses
    with `SPONSORSHIP_SWITCHED_OFF_MESSAGE` (`src/lib/domain/contributionFailure.ts`) instead:
    a supporter whose modal was open at the switch-off may already have paid from its QR, so it
    says no pledge was recorded and to contact the shelter with their bank reference
- **The staff reconcile actions are not guarded.** These are `listPendingSponsorshipsAction`,
  `reconcilePetSponsorshipAction` and `rejectPetSponsorshipAction`. Pledges already recorded
  must still be settled, so their queue on `/admin/donations` stays visible to staff in both
  states. It was hidden at first, as #338 asked; the owner chose on 2026-12-22, on #354, to keep
  it, because a pledge paid before the switch-off had no screen to settle it on.
- **Every other sponsorship surface is hidden**, including on admin pages:
  - the navbar: Sponsor Wall link, the mobile menu's Sponsor button, Sponsor Wall and Sponsor
    Portal links, and modal mount; the mobile "Donate & Sponsor" becomes "Donate". The root
    layout hands the flag to `AppShell`, which hands it to the navbar and footer
  - the footer links
  - the home page Sponsor card
  - on `PetCard`: "Sponsor Me" and the "sponsor needed" tag (`visiblePetTags`, also used by
    `PetDetailDialog` and `PetDetailView`). Tags are read through `petTagKey` and
    `petTagParts`, as every other tag reader reads them, so "sponsor-needed" goes too, and so
    does the sponsor part of a combined tag such as "Playful, Sponsor Needed"
  - the tag in the catalogue search: the gallery searches the tags `visiblePetTags` leaves, so
    "sponsor" lists no animal for a tag its card does not show
  - the profile's sponsor actions, progress bar, Support-tab highlight and modal, and its
    exclusive media panel
  - the photo-update option in email preferences. The exception is a visitor who arrives opted
    in: they keep a switch that can only turn it off, so the mail does not resume when
    sponsorship is turned back on. It stays on screen, off and locked, for the rest of the visit.
    Any link in a photo email counts, not only `unsubscribe=photo`: "Manage email preferences"
    and the plain-text link carry no parameter. `photoUpdates` defaults to true for every
    address, but only photo emails link to this page, so an opted-in visitor is a recipient
  - "Notify active sponsors" in the admin pet form
- **The copy changes.** The `/donate` title and heading, the donation form's dedication
  heading and its sponsor perks, and `/faq`: in the `sponsorship` category, entries about
  sponsorship are dropped and the category is relabelled "Donations" (`faqsForSponsorship`).
  The anonymous `getFaqsAction` returns the same rows as `/faq`.
- **Photo-update email is skipped.** `dispatchPetPhotoUpdate` returns `sponsorship_disabled`
  before reading the supporter list, even if a stale admin screen still sends
  `notifySponsors: true`.
- **Sponsor deep links are ignored.** `DonationWidget` ignores `?sponsorPetId=` and `?tier=`;
  `?pet=` still dedicates a gift.

**Why a server variable, not `NEXT_PUBLIC_*`.** A `NEXT_PUBLIC_` value is inlined into the
client bundle when the app is built. The flag is read on the server and handed to client
components as a `sponsorshipEnabled` prop. That prop defaults to `false`, so a caller that
forgets it hides sponsorship rather than showing it.

## How to turn sponsorship back on

1. **Check the conditions in #338 first**, under "When sponsorship is turned back on". #258 must be finished before the flag goes on: today a portal account can be claimed without proof that the claimant can read the supporter's email. `src/data/exclusiveMedia.json` must hold real media or none.
2. Set `SPONSORSHIP_ENABLED=true` in the deployment's environment (Vercel → Settings →
   Environment Variables, for each environment that should have it). Locally, put it in
   `.env.local`.
3. **Redeploy.** Vercel binds variables to a deployment, and every prerendered or ISR page keeps
   the value it was rendered with. The root layout passes the flag to the navbar and footer, so
   that is every such page, `/transparency` and `/bulletins` included, not only the ones that
   show sponsorship in their body (`/pets/[id]` through `generateStaticParams`, `/` and
   `/donate` with `revalidate = 300`).

   Routes, actions and the media API read the flag on every request, so even a stale page
   cannot reach a sponsorship boundary that is off.
4. To run the whole sponsorship e2e spec, export `SPONSORSHIP_ENABLED=true` before
   `npm run test:e2e`. `playwright.config.ts` passes the same value to the dev server. While it
   is off, `02_rescue_sponsorship_receipt.spec.ts` skips only its two sponsor-surface tests; the
   tier, frequency and pledge tests run in both states. **Known gap:** nothing in
   `.github/workflows` sets the variable, so CI always skips those two tests, and a break in
   that flow would not show until sponsorship is back on. Run them locally before turning it on.

With the flag on, every surface renders as it did before this change, except for wording that
changed in both states: the donation form's Malay monthly line ("kalangan penyelamat bulanan"
for "keluarga penaja bulanan") and the QR descriptions in `DonationQrSettings.tsx` and
`QrPreviewDialog.tsx`, which say "donation panel" for "sponsorship modal". The component suites
pin both states.

## The owner's answers on #354 (2026-12-22)

Three places where #338 pulled against itself were put to the owner:

1. **The "Spay / Neuter Surgery Sponsorship" gift keeps its name**, so it still shows on
   `/donate` (below).
2. **A recurring pledge cannot be cancelled while sponsorship is off.**
   `cancelRecurringPledgeAction` stays behind the flag and its screen, `/sponsor/dashboard`,
   answers 404. Nothing is charged automatically, because pledges are paid by bank transfer;
   a sponsor who wants to cancel waits until the flag is back on.
3. **Staff keep the pending pledges queue** on `/admin/donations` (above).

## Left as it is, deliberately (owner's choice, 2026-12-22)

Some uses of "sponsor" mean something other than pet sponsorship, so they still show while
the flag is off:

- the corporate "Company Sponsorship" card on `/get-involved`
- bulletins that say a fee is "fully sponsored"
- "Donors & Sponsors" in the privacy policy, which describes data the shelter still holds
- "sponsorship gifts" in the terms
- the gift catalogue's "Spay / Neuter Surgery Sponsorship" tier, which means funding a surgery.
  Its name is what a gift records, so renaming it would change stored data
- FAQ entries outside the `sponsorship` category that mention sponsorship in passing, such as
  the visiting-hours answer. Hiding them would hide the rest of what they say. Staff can edit
  them at `/admin/faqs`

**Reversible by:** setting the flag (above). Removing the flag for good means deleting
`src/lib/sponsorshipFlag.ts` and every `sponsorshipEnabled` prop. `grep -rn sponsorshipEnabled src`
lists them.
