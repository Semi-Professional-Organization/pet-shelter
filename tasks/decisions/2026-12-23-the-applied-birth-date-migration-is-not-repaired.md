# The applied birth-date migration is not repaired

**Decided:** 2026-12-23

Two open entries asked for changes to `prisma/migrations/manual/20260922_pets_birth_date/`. The
owner ran that migration in production on 2026-10-16, and the contract half dropped the `age` column
on 2026-10-19 (recorded in `ade1869`), so both are closed without a fix.

- `expand-refuses-compound-ages-written-in-short-units.md` (#106). The "fractional" guard also
  refuses `2 yrs 6 mos`, `1 yr 6 mo` and `2 y 6 m`, and tells the operator to fix a decimal that is
  not there. A refusal aborts the whole migration, so it cannot have refused a production row, and
  there is no `age` column left to run it on.
- `the-backfill-rehearsal-is-only-correct-at-positive-utc-offsets.md` (#112). Checks O1 and O2 in
  `rehearse.mjs` compare the SQL with `appRule`, a hand copy of `approximateBirthDate` that still
  uses local-time setters and the old patterns, so they can pass against a rule the app no longer
  uses. Scenario 0 of the contract rehearsal
  (`20260922_pets_birth_date_contract/rehearse.mjs`) imports the real function: trust that one.

The misreads in `approximateBirthDate` itself stay open, in
`tasks/open/approximate-birth-date-misreads-several-age-shapes.md` (#126).

**What would reverse this:** reusing the expand SQL on another database that still has an `age`
column. Read both entries first, in `git log` for those paths.
