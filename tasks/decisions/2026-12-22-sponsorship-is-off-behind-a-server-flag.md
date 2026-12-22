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
    `getPetSponsorshipSummaryAction`, which returns an empty summary
- **The staff reconcile actions are not guarded.** These are `listPendingSponsorshipsAction`,
  `reconcilePetSponsorshipAction` and `rejectPetSponsorshipAction`. Pledges already recorded
  must still be settled, so their queue on `/admin/donations` stays visible to staff in both
  states. It was hidden at first, as #338 asked; the owner chose on 2026-12-22, on #354, to keep
  it, because a pledge paid before the switch-off had no screen to settle it on.
- **Every other sponsorship surface is hidden**, including on admin pages:
  - the navbar: Sponsor Wall link, mobile Sponsor button, modal mount; "Donate & Sponsor"
    becomes "Donate"
  - the footer links
  - the home page Sponsor card
  - on `PetCard`: "Sponsor Me" and the "sponsor needed" tag (`visiblePetTags`, also used by
    `PetDetailDialog` and `PetDetailView`)
  - the profile's sponsor actions, progress bar, Support-tab highlight and modal, and its
    exclusive media panel
  - the photo-update option in email preferences. The exception is a visitor who followed a
    photo email's unsubscribe link (`unsubscribe=photo`) and is still opted in: they keep a switch
    that can only turn it off, so the mail does not resume when sponsorship is turned back on.
    Being opted in is not enough by itself, because `photoUpdates` defaults to true for every
    address
  - "Notify active sponsors" in the admin pet form
- **The copy changes.** The `/donate` title and heading, the donation form's dedication
  heading and its sponsor perks, and `/faq`: in the `sponsorship` category, entries about
  sponsorship are dropped and the category is relabelled "Donations" (`faqsForSponsorship`).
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

1. Set `SPONSORSHIP_ENABLED=true` in the deployment's environment (Vercel → Settings →
   Environment Variables, for each environment that should have it). Locally, put it in
   `.env.local`.
2. **Redeploy.** Vercel binds variables to a deployment, and three pages keep the value they
   were rendered with:
   - `/pets/[id]` is prerendered through `generateStaticParams`
   - `/` and `/donate` are ISR pages with `revalidate = 300`
   
   Routes, actions and the media API read the flag on every request, so even a stale page
   cannot reach a sponsorship boundary that is off.
3. To run the whole sponsorship e2e spec, export `SPONSORSHIP_ENABLED=true` before
   `npm run test:e2e`. `playwright.config.ts` passes the same value to the dev server. While it
   is off, `02_rescue_sponsorship_receipt.spec.ts` skips only its two sponsor-surface tests; the
   tier, frequency and pledge tests run in both states.

With the flag on, every surface renders exactly as it did before this change. The
component suites pin both states.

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
