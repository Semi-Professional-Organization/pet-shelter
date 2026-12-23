# No source of volunteer shifts is recorded

**Status:** open · opened 2026-12-23 · found while building #263

The site has no volunteer schedule. Searching `src`, `prisma`, `docs`, `tasks` and the issues on
2026-12-23 found no table, file, sheet or page that says when shifts are, how many people each needs or
who is on one. The FAQ mentions a monthly four-hour shift and an orientation on the first Saturday, and
`tasks/today.md` still lists the shift days and times as a question for the shelter. #331, a backup of
the schedule, also starts by asking the coordinator where the schedule is.

#263 records which weekdays suit an applicant. That is not a booking.

**What a first working schedule needs** is last week's rota as the coordinator keeps it, in any form,
and three answers:

- Do volunteers come on Mondays, or before 10am? The opening hours on the site are for visitors, and
  Monday is the day for deep cleaning.
- How many people does each shift need, and are cats and dogs separate?
- Does a new volunteer have to attend orientation first, and is it still on the first Saturday?

Proposed times are left out on purpose: a busy coordinator may agree to them, and a guess becomes the
schedule.

If the coordinator assigns people, the smallest version is one table and one page in the admin area. A
row is one person on one date and one shift. It keeps its own copy of the name and phone number and does
not refer to `volunteer_applications`, whose rows are deleted after a month. A table of shifts is needed
only if the times or numbers change from week to week. It does not need volunteer accounts or reminders.

**Settles when:** the coordinator has answered, and the schedule is either built or stays outside the
site by a decision entry.
