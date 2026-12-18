# A new refusal makes a snapshot rollback certain to be wrong

**Learned:** 2026-12-17

The admin pet table updates a row optimistically and, when the server refuses, restores the row
its own write was sent from. With two quick writes to one row, the second write's snapshot is the
first write's unconfirmed row. Before #291 that was a rare double failure. Then #291 added a
stale-status refusal: once the first write fails, the second is refused every time. Its rollback
then restored the first write's status, which the database never held. The PR's own refusal turned
a latent defect into a certain one. Two review rounds passed it; a third found it.

The fix keeps, per row with writes in flight, the last copy the server confirmed plus the writes
still pending. A refused write leaves the row as that confirmed copy with the others re-applied.

**Rule:** when you add a new way for the server to refuse a write behind an optimistic UI, check
what each rollback restores when writes overlap. "The snapshot I was sent from" is right only when
nothing else is in flight. Test it with two deferred writes, the first failing, and assert that the
row ends up as the server holds it.
