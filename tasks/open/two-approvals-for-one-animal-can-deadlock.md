# Two approvals for one animal at the same moment can deadlock

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 4 of PR #385, read in the code

In `atomicUpdateApplicationStatus` (`src/lib/server/applicationRepository.ts`) an approval updates
its own application, then the animal, then the animal's other open applications. Two reviewers
approving different applications for one animal lock their own rows first, and each then needs the
other's. Postgres ends one of them, and that reviewer sees a raw database error rather than "reload
and retry". No data is lost: the refused approval is rolled back whole.

The order is older than PR #385, which holds the locks a little longer.

**Settles when:** an approval locks the animal first, or a deadlock is answered with the "reload and
retry" message, with a test that runs two approvals at once on PostgreSQL.
