# An application and the exports are dated by the UTC day

**Status:** open · opened 2026-12-23 · read from the code, not reproduced

`submitApplication` (`src/actions/applications.ts`) sets `createdAt` and `updatedAt` from
`new Date().toISOString().split("T")[0]`. The server runs in UTC, so an application sent between
00:00 and 07:59 in Malaysia is given the day before. Which screens show that value, and whether the
stored row keeps it, was not traced. The names of the CSV exports, and the date of each application
in one (`src/lib/presentation/exportCsv.ts`), are UTC days too.

The browser's own calendar day, `localDayString` in `src/lib/domain/calendarDay.ts`, fits the file
names only. The date of an application is already cut to a UTC day on the server, by the action and
by `toDayString` in `src/lib/server/applicationRepository.ts`, and the time of day is gone before
the browser sees it. Those two need the shelter's time zone named on the server.

**Settles when:** all three use the Malaysian day, pinned by a test at 01:00 Malaysia time, or the owner
decides the UTC day is fine there.
