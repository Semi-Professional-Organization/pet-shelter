# Volunteer applications are stored in Postgres or refused

**Decided:** 2026-12-23 · #263, the server half of #138

- **No in-memory copy, not even with no `DATABASE_URL`.** The donation ledgers keep one for that case,
  so a deployment that lost the variable would answer "received" and forget the person at the next
  restart. This table has no such mode: it stores the row or the applicant sees an error. The cost is
  that the form cannot succeed on a developer's machine with no database, or in a Playwright run
  without one. CI's has one.
- **Both rate limits use the shared table and fail closed**, as registration does
  (`2026-11-05-registration-budgets-live-in-postgres-and-fail-closed.md`). Failing closed costs nothing
  here: when Postgres cannot be read, the application could not be stored either. The sizes are the
  adoption form's: 20 per address and 10 per email in ten minutes.
- **Availability is weekdays plus the applicant's own words**, not time slots. Nobody has recorded when
  the shelter's shifts start or end, and slots made up here would look like facts to the coordinator.
- **Kinds of help and weekdays are text checked by Zod**, not database enums, so changing a list needs
  no migration.
- **The email goes to `SHELTER_NOTIFICATION_EMAIL`**, where the other staff alerts go, and not to every
  member with the Volunteer Coordinator role. It carries the applicant's details, because until #264
  there is no screen that shows them. Its subject carries only the application's id: subjects are copied
  into the audit log, which nothing can be removed from.
- **No minimum age** (owner, 2026-12-23). The server neither asks for an age nor refuses one.
- **Not built:** a list for the coordinator (#264), a status or an edit on an application, and anything
  that holds shifts. See `../open/no-source-of-volunteer-shifts-is-recorded.md`.
