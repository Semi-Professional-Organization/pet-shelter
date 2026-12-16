# Database tests ignore local application settings

**Decided:** 2026-12-16

Tier 3b clears the shared ambient-variable list before any module under test
loads, while retaining explicitly supplied `DATABASE_URL` and
`ALLOW_REMOTE_DB_TESTS`. It does not load dotenv files. The supported
`npm run test:db` command already pins a disposable localhost database.
The direct Vitest path still requires an explicit remote opt-in.

A temporary environment probe observed the explicit localhost URL unchanged,
`PGSSLMODE` cleared, and dotenv-only settings ignored. A second run with no
explicit URL confirmed the probe did not pick up the dotenv database URL.
The existing Postgres CI job verifies the real database behavior.
