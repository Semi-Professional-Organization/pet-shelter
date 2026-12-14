# A retried file upload stores a second copy

**Status:** ASSERTED · opened 2026-12-14

`POST /api/upload` has no idempotency handling. If a client sends the same file again, for
example after a timeout, the route stores it under a new name and nothing refers to the first
copy. That is reasoned from the code (each request builds a fresh filename), not observed.

It is left this way because replay safety needs a key store that every serverless instance
shares, and there is none for this. The API conformance check exempts the route from rule C9 in
`docs/architecture/api-conformance-exemptions.json`.

**Settles when:** the route honours an `Idempotency-Key` backed by a durable store and the
exemption is deleted, or the owner decides duplicates are acceptable and records that in
`tasks/decisions/`.
