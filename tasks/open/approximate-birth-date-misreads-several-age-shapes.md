# `approximateBirthDate` misreads several shapes of age, most of them since PR #42

**Status:** open · opened 2026-10-14 · rewritten 2026-10-14 · from reviews of PR #42, each case reproduced

Every result below comes from running the real function — `master` at `187593c`, and the pre-#42
version extracted from `18c533e` — with intake `2026-06-12`, under `TZ=UTC`. The backfill verdicts
come from the patterns in `prisma/migrations/manual/20260922_pets_birth_date/migration.sql`,
emulated with Postgres's `\M` taken as "next character is not alphanumeric or `_`"; the verdicts for
`2y3m`, `5yrs8mths`, `1y6m`, `1y2w` and `6 mons` were also run against a real Postgres (pglite)
and agree. The app results were re-run on 2026-10-16 against `master` at `d6dd030`, after #113
(which changed only comments in `petAge.ts`), and are unchanged.

**Where it reaches today.** Since #94 the pet form collects a birthday directly, so this function
runs only for a record with no `birthDate`: chiefly a pet saved to browser `localStorage` before
#94, on first render. That is narrow, and widens the moment the known `petStore.ts` mount-effect
defect is fixed. Since PR #113 merged on 2026-10-15, the contract rehearsal
(`prisma/migrations/manual/20260922_pets_birth_date_contract/rehearse.mjs`) also imports this
function and pins some of its outputs. **Fixing a misread here can therefore fail that
rehearsal.** For example, it expects `1` + U+0085 + `year 6 months` to read as six months
(2025-12-12), which is itself a misread. Re-check its expectations when changing this function.

## Regressions PR #42 introduced

#42 added a trailing `\b` to each unit pattern, to stop `3 minggu` (Malay for three weeks) being
read as three months. That boundary cannot sit between a unit letter and a following digit or
letter, so shapes the earlier function read correctly now fail:

| age | before #42 | `master` | backfill |
|---|---|---|---|
| `2y3m` | 2024-06-12 (two years) | 2026-03-12 (three months) | refused, fractional |
| `5yrs8mths` | 2021-06-12 (five years) | 2025-10-12 (eight months) | refused, fractional |
| `1y6m` | 2025-06-12 (one year) | 2025-12-12 (six months) | refused, fractional |
| `1y2w` | 2025-06-12 (one year) | 2026-06-12 (intake) | refused, no unit |
| `6 mons`, `6 mon`, `6 mts` | 2025-12-12 (six months) | 2026-06-12 (intake) | refused, no unit |
| `2 yrsold` | 2024-06-12 (two years) | 2026-06-12 (intake) | refused, no unit |

`3 mgg`, the usual Malay short form of *minggu*, is different and not a regression: before #42 it
read as three **months** (2026-03-12), which was wrong, and on `master` it falls through to the
intake date, which is wrong more conservatively. It should read as three weeks, the way `3 minggu`
now does (2026-05-22) — the one case in this family that #42 fixed rather than broke. The backfill
refuses it.

**All of these are fixable in the app alone — today.** The backfill refuses every one, so changing
what the app computes for them changes nothing the migration stores. Since #113 its refusals run
in this order: a non-ASCII age (`migration.sql`, the `RAISE` at line 544 on `master` at
`d6dd030`), then "cannot be derived" (line 556), then "fractional" (line 572), then "not a
plausible animal age", over sixty years (line 583). `1y2w`, `6 mons`
and the rest have no unit it reads and stop at "cannot be derived". `2y3m`, `5yrs8mths` and
`1y6m` *do* get a unit — the trailing `3m`, `8mths`, `6m` — and are stopped only at "fractional".

**The backfill no longer constrains this fix.** It ran in production on 2026-10-16, and the contract
half dropped the `age` column on 2026-10-19 (recorded in `ade1869`), so no stored row can come to
disagree with the app. "Folded in on 2026-12-23" below says what that retired.

The fix is not a single token. Replacing each trailing `\b` with `(?![a-z])` restores the compact
compounds, but not `6 mons`, where the unit is followed by a letter; those need `mons?`, `mts?` and
`mgg` listed explicitly. The guard cannot simply be removed, because it is what keeps `3 minggu`
from reading as months.

## Other defects, each with its own status

- **Decimals, fractions and ranges read the digits beside the unit.** `0,5 tahun` — a six-month
  kitten — reads as `5 tahun`, five years; `0,75 tahun` reads as seventy-five; `1.5 bulan` as five
  months; a range such as `3-4 years` reads as its upper bound, four.
  These Malay cases are new in #42, which added the units: before it they fell through to intake.
  **The English cases are not new** — `0.5 years` reads as five years and `1.5 months` as five
  months both before #42 and on `master`. The backfill refuses all of them, but not for one reason:
  the English ones as fractional, and the Malay ones as underivable. The cause of the second is the
  backfill's *unit* patterns, which list English units only: `0,5 tahun` matches none, so it is
  stopped by the no-unit check, which runs before the fractional one ever sees it. Adding Malay
  units to the fractional pattern alone would therefore change nothing — the no-unit check would
  still refuse these first. A maintainer reproducing them on Postgres will see the "cannot be
  derived" exception, not the "fractional" one. The trap is already a lesson:
  `tasks/lessons/2026-09-22-a-regex-that-finds-a-number-beside-a-unit-does-not-find-the-number.md`.

  **Not fixable in the app alone after all.** PR #119 tried refusing these in the app and withdrew
  it: this function must return a date, so a refusal is the intake date, which shows a newborn.
  `3-4 years` went from four years to a newborn, and a list such as `Born 2022, 3 yrs` was caught
  too. Two routes remain. One is an "age unknown" result the read path can show. The other is a
  deliberate reading of a range by its lower bound and a decimal by its value, which needs a spec
  covering both decimal commas, word ranges and those list false positives. Recorded in
  `tasks/decisions/2026-10-15-the-app-does-not-refuse-a-fractional-age-it-cannot-show-as-unknown.md`,
  added by PR #119.

- **An unbounded count crashes it, or gives a junk date.** `15000000 weeks` throws `RangeError:
  Invalid time value`; `12345678 wks` returns `-234583-03-21`; `61 years` returns 1965. PR #119
  removes **the throw only**. An age-side overflow now clamps to the earliest date a `Date` holds
  (`-271821-04-20`). With an intake that is itself out of range, it returns the intake as given,
  a newborn, only when the derived date overflows too; otherwise it returns the computed date,
  which can lie far in the future (`250000 years` before `300000-01-01` gives `+050000-01-01`). In-range junk such as `-234583-03-21` and `61 years` keeps its old
  reading, deliberately: a sixty-year cap was tried and withdrawn, because it turned `61 years`
  from a senior into a newborn. A plausibility check needs the same "age unknown" result as
  decimals.

- **The return type can lie** — confirmed with `tsc`, since no runtime probe sees a type.
  `withDerivedAge({ …, birthDateIsEstimate: false })` with no `birthDate` is typed `false` but
  returns `true`; an explicitly `undefined` flag collapses the result to `never`. **Fixed by PR
  #119 once it is on `master`**, with exactly this `Omit<…> & { … }` signature and two
  `expectTypeOf` tests.

- **Three copies of the estimate rule disagree** on a row with `birthDate: ''` — which satisfies
  `NOT NULL` — **and a stored `birthDateIsEstimate: false`**. Then `withDerivedAge` and
  `buildPetPersistencePayload` return `true` while `mapDbPetToPet` returns the stored `false`. With
  the flag at its default of `true`, all three agree, so a regression test must store `false` to
  see it. Latent — no writer produces `''` today. The clean fix has `deriveBirthDate` return
  `{ birthDate, isEstimate }` and uses it at all three sites.

## A mixed-language age diverges on `master` now

Not a future risk. `1 tahun 6 months`: the app tries years first, reads `tahun`, and computes one
year (2025-06-12). The backfill reads English units only, skips `tahun`, finds `6 months`, and
**stores** six months (2025-12-12) — no refusal, because the string has a unit it reads and is not
fractional. `2 tahun 3 months` does the same. Confirmed against a real Postgres (pglite) in an
earlier review and again with the pattern emulator. The expand migration on `master` was then
queued for an owner to apply, so this was a silent wrong write waiting to happen. **Closed by PR #113,
merged 2026-10-15:** the backfill now refuses any age containing, anywhere in the string, a unit
the app reads and the backfill does not (`tahun`, `thn`, `bulan`, `bln`, `minggu`, `mggu`,
`week(s)`, `wk(s)`, `mnth(s)`, `yo`), and any age containing a non-ASCII character
(`tasks/decisions/2026-10-14-the-backfill-refuses-any-age-with-a-unit-it-does-not-read.md`). A
word neither side reads as a unit, such as `mons` in `1 year 6 mons`, is not refused. Run on
pglite against `master` at `d6dd030`: the backfill stores `1 year 6 mons` as one year
(2025-06-12), as the app reads it, and still refuses a bare `6 mons`.

**Settles when:** the remaining defects are fixed and pinned by tests: the compact compounds and
unlisted spellings; decimals, ranges and in-range junk counts (an "age unknown" result, or a
specified reading, first); and the estimate-rule copies. The throw and the return type are
settled by PR #119 once it is on `master`.

## Folded in on 2026-12-23: two entries about the backfill that has since run

- `expand-refuses-compound-ages-written-in-short-units.md` (#106). The expand migration's
  "fractional" guard also refuses `2 yrs 6 mos`, `1 yr 6 mo` and `2 y 6 m`, and tells the operator to
  fix a decimal that is not there. It refused nothing in production, and there is no `age` column
  left to run it on.
- `the-backfill-rehearsal-is-only-correct-at-positive-utc-offsets.md` (#112). Checks O1 and O2 in
  `prisma/migrations/manual/20260922_pets_birth_date/rehearse.mjs` compare the SQL with `appRule`, a
  hand copy of this function that still uses local-time setters and the old patterns, so they can
  pass against a rule the app no longer uses. Scenario 0 of the contract rehearsal imports the real
  function and is the check to trust.

Neither is worth fixing in a migration that will not run again. Both full texts are in `git log` for
those paths. If the expand SQL is ever reused, read them first.

## Correction

The first version of this entry said compact compounds and unlisted spellings were *not* fixable in
the app alone, because the backfill's `\M` "fails the same way" so app and SQL "currently agree,
both wrong". That was accepted from another session after only the app half was checked, with the
SQL half reasoned rather than read. The backfill's fractional check aborts on `2y3m`, so nothing is
stored wrong — though it runs after the no-unit check, which `2y3m` passes (third of four
stages since #113; see the order above). It also presented these as standing limits rather than as
regressions #42 introduced, and implied the decimal defect was new and Malay-only.
