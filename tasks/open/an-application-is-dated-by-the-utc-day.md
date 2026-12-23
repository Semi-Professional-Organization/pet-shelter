# An application and the exports are dated by the UTC day

**Status:** open · opened 2026-12-23 · read from the code, not reproduced

`submitApplication` (`src/actions/applications.ts`) sets `createdAt` and `updatedAt` from
`new Date().toISOString().split("T")[0]`. The server runs in UTC, so an application sent between
00:00 and 07:59 in Malaysia is given the day before. Which screens show that value, and whether the
stored row keeps it, was not traced. The dates in the CSV exports and their file names
(`src/lib/presentation/exportCsv.ts`) are made the same way.

The browser's own calendar day, `localDayString` in `src/lib/domain/calendarDay.ts`, fits the
exports. It does not fit the server action, whose device is in UTC: that needs the shelter's time
zone named.

**Settles when:** both use the Malaysian day, pinned by a test at 01:00 Malaysia time, or the owner
decides the UTC day is fine there.
