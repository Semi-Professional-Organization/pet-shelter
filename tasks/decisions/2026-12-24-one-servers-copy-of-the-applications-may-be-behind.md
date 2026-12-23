# One server's copy of the applications may be behind the database

**Decided:** 2026-12-24, by the owner (#446)

Each server keeps a copy of the applications in memory. When an approval is committed but its answer is
lost on the way back, the server that made it does not update its copy. A second save finds the
application already approved, so the applications the approval closed stay open in that copy for good.
Read by id while the database is down, one of them still says SUBMITTED.

This is accepted, and nothing will be built to mend it.

## Why

- The copy answers for an application only when the database cannot be read. The exceptions are small and
  recorded in `tasks/open/small-points-left-by-the-save-transaction.md`.
- Every other server's copy already misses every approval it did not make. Mending this one path would
  not make the fallback right.
- Whether an outage should show the copy at all is a separate question. It belongs to #183, whose first
  change (#491) kept the copy for the application tracker.

## What would reopen it

A new reader of the copy that runs while the database is up, or a choice to stop showing it in an outage.
