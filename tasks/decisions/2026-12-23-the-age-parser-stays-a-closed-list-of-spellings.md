# The age parser stays a closed list of spellings, and its misreadings are a stated limit

**Decided:** 2026-12-23, by the owner · closes issue 126

`approximateBirthDate` (`src/lib/domain/petAge.ts`) turns old age text such as "2 years" into a
birthday. Issue 126 listed spellings it does not read or misreads. They stay as they are.

**Why.** Almost nothing reaches it. The function runs only for a record with no `birthDate`. No
database read has one without, so what is left is a browser's `localStorage` copy saved before
2026-10-14, which only an edit in the admin area writes. `usePetStore` derives a birthday for the
first render, then its mount effect replaces the list with the saved one, deriving nothing. A probe
on 2026-12-23 saw `2024-06-12` on the first render and `undefined` on the second.

**A correction after the owner decided.** The owner was told the reading lasts one render. Pull
request 477, merged the same evening, made `petAgeLabel` read the age text again for the Malay site,
so in such a browser a misread age does last there. The English site shows the saved text as typed.
The set of browsers is as small as before, and nothing misread is stored.

**What a wider parser would do.** A candidate that also read a hyphen, `wo`, `w`, `mnt`, `thun`,
`mgu` and a trailing day count was measured on a copy. It read every spelling below and left
ranges and decimals alone, but `8 weeks, mum is 2-year-old` went from eight weeks to two years.

**The limits, with an intake of 2026-06-12:**

- Read as the intake date, so a newborn: `6-month-old`, `8-week-old`, `2-year-old`, `8wo`, `8w`,
  `3 mnt`, `2 thun`, `3 mgu`, `6m2d`, `8w2d`.
- A smaller part wins: `1y6.5m` and `2y1.5m` are five months, `1y6-8m` eight months, and
  `2m 3f, 8 weeks` two months.
- Decimals and ranges read the digits beside the unit: `0,5 tahun` and `2.5yrsold` are five years,
  `1.5 bulan` five months, `3-4 years` four years.
- Junk counts are not refused: `61 years` is 1965, `12345678 wks` is `-234583-03-21`, and a count
  too large for a `Date` clamps to the earliest one. Why refusing them is worse:
  `tasks/decisions/2026-10-15-the-app-does-not-refuse-a-fractional-age-it-cannot-show-as-unknown.md`.

**What was fixed.** Three copies of the rule for "is this birthday an estimate" disagreed on an
empty `birthDate` stored with `birthDateIsEstimate: false`. `deriveBirthDate` now returns the date
and the flag together, and all three use it.

**What would reopen this.** Such a browser turning up in use, the mount effect starting to derive
ages, or an import of age text. Then an "age unknown" result is the better first
step, since it also settles decimals, ranges and junk. After any change to the function, run
`npx tsx prisma/migrations/manual/20260922_pets_birth_date_contract/rehearse.mjs`.
