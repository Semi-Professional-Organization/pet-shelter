# Nothing stops an old clone recreating `master`

**Status:** open · opened 2026-10-30 · narrowed 2026-12-23, when the rest was observed

The default branch became `main` on 2026-10-28. Ruleset "Basic" protects only the default branch, so
a clone made before the rename that pushes its local `master` recreates an unprotected branch. If
Vercel's Production Branch were still `master`, that push would go to production unreviewed; which
branch it names has not been read, only that `main` deploys. No `master` exists on the remote today.

This entry also asked whether the ledger mirror and production deploys work from `main`. Both were
observed on 2026-12-23: the mirror run for `84210c5e` succeeded and all 102 ledger issues link the
org repository on `main`; GitHub records a successful Production deployment for the same commit; and
a dry run of `node scripts/issue-groups.mjs` reported in sync.

**Settles when:** the owner adds a rule that blocks creating `master`, or a decision entry accepts
the risk.
