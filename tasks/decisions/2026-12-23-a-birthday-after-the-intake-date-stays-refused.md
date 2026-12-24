# A birthday after the intake date stays refused, for an animal born at the shelter too

**Decided:** 2026-12-23, by the owner · closes issue 111

`petFormSchema` refuses a pet whose `birthDate` is after its `intakeDate`. Issue 111 said that rule
stops staff entering a puppy born at the shelter with its true birthday and its mother's intake
date. The rule stays. An animal born at the shelter enters its care on the day it is born.

**What the issue missed.** The pet form has no control for the intake date and never had one
(`git log -S'register("intakeDate")' -- src` finds nothing), so nobody can type a mother's intake
date. A new record gets the day its form was opened, which is almost always on or after any true
birthday. The birthday that was refused in ordinary use was today's, entered before 08:00 in
Malaysia, because the default was the UTC day. Issue 146 fixed that, and
`tests/components/adminDateDefaults.test.tsx` saves such an animal at 01:00. One case is left: a form
opened before midnight and still open after it refuses an animal born since. Closing and opening it
again gets the new day.

**No stored row is stranded.** The query in the closed entry, which covers all four rules the form
applies to a birthday, was run on the production branch on 2026-12-23 in a read-only transaction:
8 pets, 0 rows. The same run found 0 rows whose intake date is not `YYYY-MM-DD` and 0 whose intake
date looks a day early from the UTC default. The query cannot see an impossible day such as
`2024-02-30`. A writer that omits `birthDate` still stores the column default, 1 January 2024.

**Not chosen.** Dropping the rule would also accept a mistyped birthday. Adding an intake date field
is a feature with questions of its own: `tasks/open/staff-cannot-enter-or-correct-an-intake-date.md`.
If that field arrives, this rule starts to matter to people and needs a line of help beside it.
