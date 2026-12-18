# Without Docker, the Postgres tier runs on pglite-socket, provisioned by pg rather than Prisma

**Learned:** 2026-12-16

Docker Desktop would not start on this machine, so `npm run db:up` and therefore `npm run test:db`
were unavailable, and a build agent wrote "an integration-db test belongs here but cannot run".
It could. `@electric-sql/pglite-socket` is already in `node_modules` (a transitive dependency),
and its server speaks the PostgreSQL wire protocol:

    node node_modules/@electric-sql/pglite-socket/dist/scripts/server.js --db=memory:// --port=5432 --host=::1 --max-connections=10

Three things had to be found by trial:

- **Bind `::1`, not `127.0.0.1` and not `::`.** Prisma resolves `localhost` to `::1` on this
  machine, so an IPv4-only server gets P1001. Binding `::` (every interface) was refused by auto
  mode as exposing a database server; the loopback address is what was wanted anyway.
- **`prisma db push` cannot provision it.** `npm run db:push:local` still reports P1001 against
  pglite-socket while plain `pg` connects over both `localhost` and `::1`. So the schema was built
  with a `pg` script instead: the pre-change table shape, then the branch's own
  `prisma/migrations/manual/*/migration.sql`. That is a stronger test than `db push` for a manual
  migration, because it is the shape production will have after the owner applies the file.
- **Run one file, not the tier.** `npm run test:db -- <file>` works; the whole tier needs every
  table, which only `db push` would create.

It found something a fake could not show: the adapter really does report a concurrent duplicate
address as P2002 naming `email`, which is the shape the new code reads as "already asked".

**Rule:** when the Postgres tier cannot start, do not record "cannot run" until pglite-socket on
`::1` has been tried. Provision it with `pg` from the real migration SQL and run the one
`tests/integration/db/*.postgres.test.ts` file the change needs. CI's Postgres job still runs the
full tier against real Postgres; this is the local evidence, not a replacement for it.
