# Small points left by the Docker command for the database tests

**Status:** open · opened 2026-12-24 · from the review of the pull request for #142, all rated Low, read in
the code and not reproduced

In `scripts/test-db-docker.mjs`:

1. A second Ctrl+C reaches `docker compose down` as well and can leave the container behind.
2. SIGTERM only sets a flag, so on Linux a `kill` waits for the running step to end by itself.
3. The status of `docker compose port` is not read. A Ctrl+C between two steps ends in a stack trace and
   exit code 1 instead of 130. The container is still removed.
4. The project is named after the process id. If a killed run left a container and a later run gets the
   same id, that run uses the old container. A random suffix settles it.
5. The seed inherits `PGSSLMODE` and the other `PG*` variables of the shell. With `PGSSLMODE=require` it
   asks the container for TLS and fails. Blank them with the three switches.

Beside it:

6. `tests/unit/testDbDocker.test.ts` does not assert `-p` and `-f` on the docker commands. They are what
   keeps `down --volumes` away from the development database, so this one is worth doing first.
7. "What is *not* on this list" in `.claude/templates/triage-rules.md` names `db:push:local`,
   `db:seed:local` and `test:db` without the `docker ps` check that section 1 now asks for.
8. The error in `tests/integration/db/schemaIntegrity.postgres.test.ts` for a database with no fixture pets
   still names the two `:local` commands and not `npm run test:db:docker`.

**Settles when:** the eight are fixed together in the next change to that script, or the owner says which
to leave.
