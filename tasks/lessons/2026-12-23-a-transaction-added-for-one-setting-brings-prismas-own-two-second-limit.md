# A transaction added for one setting brings Prisma's own two-second limit

**Learned:** 2026-12-23

The plan for #285 wrapped the rate-limit upsert in `prisma.$transaction([...])` only to set a
`statement_timeout` for it. A review of the plan, before any code, found that the array form
without options allows 2 seconds to get a connection and begin (`maxWait`) and 5 seconds in all
(`timeout`). The first staff access request after the database idles can take longer than 2
seconds to connect, so the change would have refused it as "temporarily unavailable", on a path
that fails closed. Nothing local would have shown it: the unit tier doubles the client and the
Postgres suite runs against a database that is already awake. `src/lib/server/donationLedger.ts`
already set its own limits for the same reason, a few files away.

The same review found the planned test could pass on a `TypeError`: the unit double had no
`$transaction`, and the code under test turns any error into "unavailable", which is what the
outage tests assert.

**Rule:** when a query moves into `$transaction`, pass `maxWait` and `timeout` explicitly and say
in a comment what each is matched to. Grep for how the repo's other transactions set them first.
When the code under test turns every error into one answer, a test of that answer must also
assert what was called, or a missing method on the double passes it.
