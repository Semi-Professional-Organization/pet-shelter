# The Better Auth tables ship empty, as one statement, and the backfill waits

**Decided:** 2026-12-23. The step itself is the owner's (plan step 2, "yes to all three"); the choices
below are the implementing session's.

`prisma/migrations/manual/20261223_better_auth/` adds `auth_sessions`, `auth_accounts`,
`auth_verifications` and two `users` columns. Nothing reads them until step 3.

## Each file is one `DO` block, with no `BEGIN` and `COMMIT`

Nearly all other manual migrations wrap several statements in a transaction. That protects them only if the
Neon SQL editor sends the file in one piece, which nobody has observed. A single `DO` block is applied
completely or not at all either way. It also puts the lock timeout ahead of the advisory lock, so the
file cannot wait for ever, and after an error it can simply be run again. The older form, after a lock
timeout, refused a second paste in the same session until somebody typed `ROLLBACK`.

`20260918_remove_e2e_test_receipts/cleanup.sql` had already taken this form, and it ran in production.

## The backfill ships now and runs around step 3

Nothing reads the copied hashes before step 3, so an early copy can only go stale. It is here because
it was rehearsed against these tables. It copies `ACTIVE` and `SUSPENDED` members only, with
`ON CONFLICT DO NOTHING`:

- `DO UPDATE` would replace a password chosen after the switch with the old one.
- `DO NOTHING` without the status filter would keep an invited person's placeholder hash after they
  choose a password, and lock them out.
- A filter on the hash's format would lock out anyone whose hash was pasted by hand with a stray
  newline, which signs in today.

## Names and types

`AuthSession`, `AuthAccount` and `AuthVerification`, because `Session` and `Account` would read as the
app's own. The cost: Better Auth's `joins` option, off by default, does not work with them.

`emailVerified` has a plain `@default(false)`, so Prisma names it in every insert, and a build deployed
before the migration cannot add a user. `@default(dbgenerated("false"))` avoids that, but then
`db:check-drift` reports a difference for ever. Applying the file first is the simpler answer.

## The rollback runs after the code, not before

The reverse of `20261216_staff_access_requests`, whose older builds could not read its new values. Here
older builds ignore the new objects, and removing them under a step 2 build breaks invitations.

It refuses while `auth_accounts` holds a password that `users` does not, rather than only saying so in
its header. Late in step 5 that table has the only copy of some passwords, and the release runbook says
to run the `rollback.sql` beside a migration.

## Two check queries the plan did not ask for

`IF NOT EXISTS` keeps an object that already has the right name and the wrong shape. `verify.sql` answers
"OK" in one row, without needing a checkout of the branch. `verify-backfill.sql` lists anyone whose
sign-in row is missing or differs. It began as a comment in `backfill.sql`, where pasting the file showed
no rows, which is also its answer when all is well.

## Reversible, and why someone might

Until step 3, all of it: roll the code back, then run `rollback.sql`. The single block is a choice for
this migration, not a rule for every one: a file that needs `CREATE INDEX CONCURRENTLY` cannot use it,
nor `BEGIN … COMMIT`.
