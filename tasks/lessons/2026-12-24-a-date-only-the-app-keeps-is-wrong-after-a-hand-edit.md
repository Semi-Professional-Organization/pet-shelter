# A date only the app keeps is wrong after a hand edit

**Learned:** 2026-12-24

#548 deletes declined requests by `updatedAt`. I traced every writer in the code, and so did an
independent review, and both of us concluded that no staff account could match. But Prisma sets
`@updatedAt` in the client. A status typed in SQL leaves the old date, so such an account would have been
deleted on the first night, weeks before the check we had told the owner to run.

**Rule:** before a job deletes by a date, ask what writes that date and what does not. If a person with
database access can change the row without it, add a condition that a real target always meets and a
wrong one does not. Put any check for the owner before the first run, not before the first expected hit.
