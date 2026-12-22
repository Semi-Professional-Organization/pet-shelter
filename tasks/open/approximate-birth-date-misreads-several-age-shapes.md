# `approximateBirthDate` misreads decimals, ranges and spellings it does not list

**Status:** open · opened 2026-10-14 · rewritten 2026-12-23 · each case reproduced

**Where it reaches today.** Since #94 the pet form collects a birthday directly, so this function
runs only for a record with no `birthDate`: chiefly a pet saved to browser `localStorage` before
#94, on first render. That is narrow, and widens the moment the known `petStore.ts` mount-effect
defect is fixed. The contract rehearsal
(`prisma/migrations/manual/20260922_pets_birth_date_contract/rehearse.mjs`) imports this function
and pins some of its outputs, so re-run it after any change here.

The compact and unlisted spellings #126 first tabulated (`2y3m`, `6 mons`, `2 yrsold`, `3 mgg`)
were fixed on 2026-12-23 and are pinned in `tests/unit/petAge.test.ts`.

## Spellings still not read

Each falls through to the intake date, which shows a newborn:

- a hyphen between number and unit: `6-month-old`, `8-week-old`, `2-year-old`;
- `8wo` and `8w` for weeks (a bare `w` is read only straight after another unit, as in `1y2w`);
- `3 mnt`, `2 thun`, `3 mgu`;
- a trailing day count with no space: `6m2d` and `8w2d` (`1y6m2d` reads the year).

Reading a hyphen needs care: `3-4 years` must not become three.

## A smaller unit or a sex count wins

Both read as before 2026-12-23:

- a decimal or range in the second part of a compact age drops the first: `1y6.5m` and `2y1.5m`
  read as five months, `1y6-8m` as eight;
- a spaced sex count reads as months: `2m 3f, 8 weeks` is two months. Only the joined `2m3f` is
  passed over.

## Decimals, ranges, junk counts and the estimate flag

- **Decimals, fractions and ranges read the digits beside the unit.** `0,5 tahun` — a six-month
  kitten — reads as `5 tahun`, five years; `0,75 tahun` reads as seventy-five; `1.5 bulan` as five
  months; a range such as `3-4 years` reads as its upper bound, four. The same misread reaches the compact and
  unlisted spellings read since 2026-12-23: `2.5yrsold` and `1.5y6m` both come out as five years.

  **Not fixable in the app alone after all.** PR #119 tried refusing these in the app and withdrew
  it: this function must return a date, so a refusal is the intake date, which shows a newborn.
  `3-4 years` went from four years to a newborn, and a list such as `Born 2022, 3 yrs` was caught
  too. Two routes remain. One is an "age unknown" result the read path can show. The other is a
  deliberate reading of a range by its lower bound and a decimal by its value, which needs a spec
  covering both decimal commas, word ranges and those list false positives. Recorded in
  `tasks/decisions/2026-10-15-the-app-does-not-refuse-a-fractional-age-it-cannot-show-as-unknown.md`.

- **An unbounded count gives a junk date.** `12345678 wks` returns `-234583-03-21`; `61 years`
  returns 1965. PR #119 removed the crash only. An age-side overflow now clamps to the earliest date a `Date` holds
  (`-271821-04-20`). With an intake that is itself out of range, it returns the intake as given,
  a newborn, only when the derived date overflows too; otherwise it returns the computed date,
  which can lie far in the future (`250000 years` before `300000-01-01` gives `+050000-01-01`). In-range junk such as `-234583-03-21` and `61 years` keeps its old
  reading, deliberately: a sixty-year cap was tried and withdrawn, because it turned `61 years`
  from a senior into a newborn. A plausibility check needs the same "age unknown" result as
  decimals.

- **Three copies of the estimate rule disagree** on a row with `birthDate: ''` — which satisfies
  `NOT NULL` — **and a stored `birthDateIsEstimate: false`**. Then `withDerivedAge` and
  `buildPetPersistencePayload` return `true` while `mapDbPetToPet` returns the stored `false`. With
  the flag at its default of `true`, all three agree, so a regression test must store `false` to
  see it. Latent — no writer produces `''` today. The clean fix has `deriveBirthDate` return
  `{ birthDate, isEstimate }` and uses it at all three sites.

**Settles when:** the spellings above are read or deliberately refused, decimals and ranges have
an "age unknown" result or a specified reading, junk counts likewise, and the estimate-rule copies
agree, each pinned by a test.
