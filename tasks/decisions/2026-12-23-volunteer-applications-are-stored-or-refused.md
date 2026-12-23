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
- **An application is deleted a month after it arrives** (owner, 2026-12-23), 31 days, contacted or not.
  The deletion runs after each new application. A daily scheduled job would be more exact, and would add
  a public route and a job nobody watches; the notice says "about one month" instead. The rota must keep
  its own copy of a name and phone number, because a row here does not last.
- **The email carries nothing the applicant typed**, only the application's id and a link to the
  coordinator's list. A copy in the inbox would outlive the month. It goes to
  `SHELTER_NOTIFICATION_EMAIL`, where the other staff alerts go. The cost is that the coordinator has to
  sign in to see who applied. This changed on 2026-12-23: the first version carried the details, because
  no screen shows them until #264, but #264 ships the form and the list together.
- **Two kinds of help: regular shifts and project days.** Fostering goes through the adoption
  application (`2026-10-02-foster-uses-the-adoption-process.md`). "CSR" became project days, because
  `/get-involved` offers those to one person as well as to a company.
- **No minimum age** (owner, 2026-12-23). The server neither asks for an age nor refuses one.
- **Not built:** a list for the coordinator (#264), a status or an edit on an application, and anything
  that holds shifts. See `../open/no-source-of-volunteer-shifts-is-recorded.md`.
