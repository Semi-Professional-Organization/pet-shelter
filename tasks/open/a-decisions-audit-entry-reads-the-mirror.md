# A decision's audit entry takes its previous status and applicant from the mirror

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

`atomicUpdateApplicationStatus` in `src/lib/server/applicationRepository.ts` audits a decision with
`before: oldStatus`, read from this instance's in-memory mirror rather than from the row its
transaction read. When another instance moved the application on, the entry records a transition
that did not happen. The mirror row is also taken by an index found before the transaction is
awaited, so an application submitted meanwhile shifts it, and the adoption entry can name another
applicant.

Only the audit text is affected: the writes to the mirror match by id. `main` has the same code.
PR #334 made the entries for the applications an approval closes follow the transaction (#215), not
this one.

**Settles when:** both values come from the transaction's own row, with a test whose mirror
disagrees with the database.
