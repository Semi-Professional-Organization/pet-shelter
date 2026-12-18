# Two admins editing one animal is last-write-wins

**Status:** ASSERTED · opened 2026-12-16 · left by the pets CRUD batch (#291), reasoned from the code

Admin pet writes now carry the status the admin's screen showed, and the server refuses a write
when the stored status differs (`tasks/decisions/2026-12-16-admin-pet-writes-carry-the-status-the-screen-showed.md`).
That stops a stale screen undoing an approval. An edit no longer writes the archive pair, so it
cannot undo an archive either.

What remains is any other column. Admin A opens an animal's edit form, and admin B saves a new
description or gallery. A's save then writes A's copy of those fields over B's, because the status
did not change and nothing else is compared. The same holds for the admin table's optimistic row,
which is never refreshed from the server during a session.

The upgrade path is a version match: the table and the form send the `updatedAt` they read, the
write puts it in its `where`, and every client write adopts the version it gets back. The adoption
half is why it was not done in the batch: the table never takes the server's copy back after a
write today, so a version token would refuse the admin's own second write.

**Settles when:** an edit from a form opened before another admin's save of a different field is
refused, pinned by a test that saves two edits from the same starting copy and asserts the second
fails and the first's field survives. Or an owner decision that last-write-wins is acceptable for
the shelter's staff size, recorded in `tasks/decisions/`.
