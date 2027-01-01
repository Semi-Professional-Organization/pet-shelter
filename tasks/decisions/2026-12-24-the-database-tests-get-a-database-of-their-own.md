# The database tests get a database of their own, made and removed by one command

**Decided:** 2026-12-24 · for #142

`npm run test:db:docker` starts a Postgres 17 container, applies the schema and the seed, runs
`tests/integration/db/` and removes the container.

- **Its own compose file, not a second service in `docker-compose.yml`.** `npm run db:up` starts every
  service in that file, and the development database is Postgres 16 with a volume worth keeping.
- **A port that Docker picks, not a fixed one.** 5432 belongs to another project on the owner's machine,
  and two checkouts must be able to run at once. The script asks Docker for the port and refuses any
  address but 127.0.0.1.
- **The address is built, never read.** `prisma db push` and the seed have no undo, and `.env.local` names
  production there. The script sets `DATABASE_URL` for every step and blanks the three switches that
  would allow a remote target. Blank and not absent, because dotenv fills in an absent variable.
- **`npm run test:db` stays as it is.** CI provides its own Postgres on 5432 and runs that command.
- **Agents run it too.** The owner approved that here on 2026-12-23, the `prisma db push` inside it
  included, because it reaches only the container that it starts. The rule that denies agents
  `npx prisma db push` itself stays.

First full run, on Windows on a loaded machine: 13 files and 108 tests in 5 min 42 s. Ctrl+C was tried
during the seed, during the tests and through `npm run`; the container was removed each time. Not tried
on Linux.
