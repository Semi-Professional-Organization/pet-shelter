# The clean-up of old rate-limit rows has no guard and no timeout

**Status:** open · opened 2026-12-23 · read from the code, not seen to cause trouble

About one admitted check in fifty deletes every expired row of `rate_limit_buckets` after its
response is sent (`sweepExpiredRateLimitBuckets`, `src/lib/server/rateLimitBuckets.ts`).

- **Nothing stops two at once.** Two server instances, or two requests on one, can run the same
  delete together. The second waits for the first and then finds nothing.
- **It has no time limit.** A delete that stalls keeps one of the instance's ten database connections
  until it ends.

Refused checks no longer start one, so a flood on one key does not. A flood spread over many keys
still can. At this shelter's volume the table holds a few rows and the delete is instant.

**Settles when:** the delete has a timeout and at most one runs at a time (one transaction that sets
`statement_timeout` and takes `pg_try_advisory_xact_lock` would do both), or it moves to a scheduled
job.
