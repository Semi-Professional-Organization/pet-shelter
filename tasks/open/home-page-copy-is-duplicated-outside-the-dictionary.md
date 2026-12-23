# Some page copy is still written twice, once outside the dictionary

**Status:** open · opened 2026-09-22 · recounted 2026-12-23

Many components write their copy in place as `isMs ? "…" : "…"` instead of reading
`src/lib/i18n/translations.ts`. Where a dictionary key holds the same English sentence, the two can
drift apart and nothing compares them.

## Settled on 2026-12-23

- **No key goes unread.** 84 keys that no page read were deleted, and
  `tests/unit/translationKeysHaveReaders.test.ts` fails when a new one appears. It lists three keys by
  name, because the code builds them from a pet's training list.
- **"Our Care Standards" on the home page reads the dictionary.** Six of its eight Malay texts differed
  from the dictionary's. The page's wording won, so nothing changed on screen.
- **The navbar and the footer name most links alike.** The September table of five drifting links is out
  of date. Four links still differ, and they are listed below.

## What remains

Found by comparing the English half of every such pair in `src` with every dictionary value.

**The same words in both languages: thirteen places that could read a key with no visible change.**

| Where | English | Key |
|---|---|---|
| `AdoptOrFoster.tsx`, `PetGallery.tsx` | Adopt or Foster | `nav.adoptOrFoster` |
| `AdoptOrFoster.tsx` | Apply to Adopt | `petDetail.applyToAdopt` |
| `AdoptOrFoster.tsx` | Apply to Foster | `petDetail.applyToFoster` |
| `DonationWidget.tsx` | Direct Bank Transfer | `donations.bankTransferTitle` |
| `PetChooserCarousel.tsx` | Adoptable | `pets.trackAdoptable` |
| `GetInvolvedView.tsx`, `HomeSections.tsx` | Get Involved | `nav.getInvolved` |
| `GetInvolvedView.tsx`, `HomeSections.tsx` | Volunteer | `nav.volunteer` |
| `GetInvolvedView.tsx` | Corporate CSR & Partnerships | `nav.corporateCsr` |
| `TransparencyPageView.tsx` | Where Your Money Goes | `nav.transparency` |
| `HomeSections.tsx` | Donate | `nav.donateShort` |

Some of these are a heading or a button that happens to share a menu label's words. Reading the menu's
key there would tie the two together, so each needs a look first.

**The same English with different Malay: someone has to choose the wording.**

| English | Malay in place | Malay in the dictionary |
|---|---|---|
| Meet Our Animals | "Lihat Haiwan Reskue" (navbar menu, home page button), "Lihat Haiwan Kami" (transparency page) | `pets.title`: "Kenali Haiwan Kami" |
| Donate & Sponsor | "Taja & Sumbang" (donate page) | `nav.donate`: "Derma & Penajaan" |
| Coexistence through TNRM & Education | "Kewujudan Bersama melalui TNRM" (navbar tagline) | `hero.tnrmHeadline` also names education |

The navbar's Malay tagline is a shortened form. Shortening the English to match was tried on 2026-09-22
and reverted, because education is one of the three pillars the home page names.

**Four links carry several names.** `/pets` is "Meet Our Animals", "Animals" and "Browse All Animals" in
the navbar and "Adoptable Pets" in the footer. `/donate` is "Donate" in the top bar and
"Donate & Sponsor" in the mobile menu and the footer. `/bulletins` is "Bulletins" in the navbar and
"Shelter Bulletins" in the footer. `/transparency` is "Transparency" in the navbar and "Where Your Money
Goes" in the footer. The last two are short and long forms read from separate keys, on purpose or not.

Most in-place pairs match no key at all. They are written once, so they cannot drift, but a translator
who works in the dictionary never sees them.

**Settles when:** no page writes a sentence that a dictionary key also holds, or each remaining case is
kept with a reason.
