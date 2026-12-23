# A refused rate-limit check reads, and an admitted one writes

**Decided:** 2026-12-23 (#285)

The shared rate limits live in one Postgres table. Every check used to write to it, refused or not,
so a flood of refused requests was a flood of writes to the database the whole site uses. The write
had no time limit either: a database that accepted it and then stalled held the request open.

- **A refusal is one read.** `checkSharedRateLimit` first asks whether the budget's row is at its
  limit in a window that has not ended. If so it refuses from that answer. It writes nothing, and it
  does not wait for a lock.
- **Only the write admits.** Otherwise the same atomic write as before counts the hit and decides.
  Two servers can both read "not spent" for the last place, and only one of them gets it.
- **The write gives up after 3 seconds.** It runs in a transaction that sets Postgres's
  `statement_timeout` for that transaction only, so no later query inherits it. A write cancelled
  this way refuses the request as "temporarily unavailable", as any other database error does.
- **`maxWait` is set to 10 seconds.** Prisma's default gives a transaction 2 seconds to get a
  connection and begin. A database waking from idle can take longer, and the first request after a
  quiet spell would have been refused.
- **Only an admitted check can start the clean-up of old rows**, about one in fifty of them, so a
  flood of refusals no longer starts clean-ups.

## What it costs

An admitted check is now one read and one short transaction (begin, set the timeout, write, commit)
where it was one statement. A refused one is still a query, so a flood on one key is a flood of
reads. A flood spread over many keys still writes once for each admitted check.

## What the timeout does not cover

Postgres counts from the statement reaching it. That covers a wait for a locked row and a slow
server. It does not cover a dead network or the wait for a connection from the pool. The read has no
timeout of its own.

## Not chosen

- **Remembering refusals in each server's memory.** Tried and removed in 2026-11
  (`2026-11-05-registration-budgets-live-in-postgres-and-fail-closed.md`), because the copy outlived
  the row and could refuse after the row would admit. The read here is of the row itself, so it
  cannot disagree with it. That entry's "Every check is one upsert" no longer holds.
- **One statement that both reads and writes.** It would be a new query on the path that decides who
  gets in. Two statements leave the write as it was tested.

Reversible: remove the read, and the write decides alone again, as it still can.
