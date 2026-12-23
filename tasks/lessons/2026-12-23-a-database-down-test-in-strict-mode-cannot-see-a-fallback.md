# A "database is down" test in strict mode cannot see a fallback to memory

**Learned:** 2026-12-23

#263 forbids a silent copy in memory, and two integration tests claimed to prove there was none: one
with the database refusing the write, one with no `DATABASE_URL`. Both passed. A reviewer rewrote the
repository to fall back to memory in this repository's usual style, and both still passed.

`vitest.config.mts` gives the integration project `STRICT_PERSISTENCE=true`. In that mode
`handlePersistenceError` always rethrows, and `isDatabasePersistent()` is true even with an empty
`DATABASE_URL`. Production does not run in that mode, so there the same code would have answered
"received" and lost the person.

**Rule:** a test that says a failed write is refused stubs `STRICT_PERSISTENCE` to `"false"`, and is seen
failing against a repository written with the usual fallback.
