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
  Vercel calls a route once a day (`vercel.json`), and the route deletes what is overdue. The first
  version deleted after each new application, which needed no route. The review showed that with nobody
  applying, a person's details stayed for as long as the quiet lasted. The rota must keep its own copy
  of a name and phone number, because a row here does not last.
- **The deletion route is public and asks for no secret.** It reads no input, says nothing about the
  rows, and deletes only what the next run would. A secret would be one more value to set in
  production, and nothing would be deleted until somebody had set it. Give the route a secret before it
  does anything a stranger should not be able to start. Vercel calls its cron jobs a legacy feature to
  be moved to "Schedules" later; that changes who calls the route, not the route.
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
