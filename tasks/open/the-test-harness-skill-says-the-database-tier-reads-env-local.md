# The test-harness skill says the database tier reads `.env.local`, and it does not

**Status:** open · opened 2026-12-23 · read while planning #142

`.claude/skills/test-harness/SKILL.md` says the `integration-db` project swaps in
`integrationEnv.ts`, "which loads `.env.local` and then `.env` so `DATABASE_URL` is set before
Prisma loads". The file does the opposite: it keeps `DATABASE_URL` and `ALLOW_REMOTE_DB_TESTS` as
npm or CI set them, deletes every other variable the code reads, and reads no dotenv file.

The sentence matters because every agent is told to read that skill before touching a test, and
`.env.local` on the owner's machine names the production database. A reader who believes it would
expect a bare `vitest run --project integration-db` to find a database, and it fails instead with
"DATABASE_URL is unset", which is the safe outcome.

Two more things in the same place are out of date and belong with #142: the error text in
`tests/integration/db/support/database.ts` tells the reader to run `npm run db:up`, which starts
the development database (Postgres 16, with a volume) where CI runs 17.

**Settles when:** the skill describes what `integrationEnv.ts` does, in the pull request for #142
or sooner.
