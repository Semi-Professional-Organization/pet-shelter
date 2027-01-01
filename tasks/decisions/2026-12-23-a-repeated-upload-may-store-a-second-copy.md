# A repeated upload may store a second copy

**Decided:** 2026-12-23 by the owner ("yes approve all recommendation"), for #324

`POST /api/upload` stores a new file for every request, so one request sent twice stores two files,
which was observed on 2026-12-23. That is accepted, and no key store is built.

- Nothing sends an upload twice. The three callers (`ImageUpload`, `QrImageUpload` and the
  transparency editor) send once and show an error.
- A second copy costs one unused file. No record refers to it.
- An `Idempotency-Key` needs a store every serverless instance shares, which means a table and a
  migration for a case nothing causes.

**When this changes:** if uploads get real storage and a client that retries, the client's key can be
the stored object's name, so the storage is itself the durable store and still no table is needed.
Uploads store nothing in production today: `tasks/open/admin-uploads-store-nothing-in-production.md`.

The API conformance check exempts the route from rule C9 and names this entry.
