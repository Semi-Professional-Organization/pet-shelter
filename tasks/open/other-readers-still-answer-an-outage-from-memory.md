# Other readers still answer a failed query from memory

**Status:** ASSERTED · opened 2026-12-23 · read from the code while fixing the boards and the profile page
(`tasks/decisions/2026-12-23-a-failed-read-is-not-shown-as-records.md`), not reproduced

- **The home page** is saved and renewed every five minutes (`src/app/page.tsx`). A renewal during an
  outage replaces the real animals with whatever this server holds in memory, on a fresh one the demo
  animals, until the first renewal after recovery. A renewal that threw would keep the good page, but a
  build that cannot reach the database would then fail.
- **Tracking an application** (`lookupApplicationStatusAction` in `src/actions/applications.ts`) looks in memory
  when the query fails, so an applicant with a correct reference is told that no application matches.
- **The sponsor dashboard** (`src/lib/domain/sponsorAccess.ts`) drops a sponsored animal that the
  in-memory list does not hold, if only the pets query fails.
- **The donation QR codes and shelter name** (`src/app/layout.tsx`, through
  `src/lib/domain/donationQrConfig.ts`) come from the settings, whose reader also answers from memory. The
  layout wraps every page, so a page saved while only that query fails keeps those values.

**Settles when:** each says the records are out of reach, or is written down as accepted.
