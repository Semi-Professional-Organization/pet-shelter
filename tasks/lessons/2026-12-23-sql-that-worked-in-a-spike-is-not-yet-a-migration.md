# SQL that worked in a spike is not yet a migration

**Learned:** 2026-12-23

The Better Auth plan carried its spike's SQL as "the tested migration". The spike had tested that
sign-in worked on those tables, which it did. Run against this repository's schema, the same file gave
one unique index a name Prisma does not expect, so `db:check-drift` failed and `db:push` was blocked.
It also stopped on a second run, and its backfill overwrote a newer password.

**Rule:** before a plan calls SQL ready to apply, run it twice on a database built from the current
schema, then `db:check-drift` against the models it is meant to match. Until then, call it the spike's
SQL.
