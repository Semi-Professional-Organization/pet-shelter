# Admin pet writes carry the status the screen showed, not an `updatedAt` version

**Decided:** 2026-12-16

`updatePet` and `updatePetStatus` take an optional last argument, `{ status }`: the status the
admin's table row or edit form showed when the admin acted. The action reads the animal from the
database and refuses the write, with nothing written, when that status differs from the stored one
(compared through `normalizePetStatus`). The repository's write still matches only the status that
read returned, which covers the window between the read and the write. `usePetTableController`
always sends the token: the row's status for a status change, and the status the form opened with
for an edit.

**Why status and not `updatedAt`.** #291's entry named `updatedAt` as the likely mechanism, and
both the brief and the entry allowed either. The admin table is optimistic: it applies a change
locally, syncs in the background, and never takes the server's copy back after a write. A version
token would therefore be out of date after the admin's own first write. Archive then edit, or two
quick status changes, would be refused as stale until a reload, unless every write path were also
changed to adopt the version it returned. The two hazards the entry describes are both covered
without that:

- **A stale table or form undoing an approval.** Refused by the status token.
- **A stale edit overwriting a concurrent archive.** An edit no longer writes the archive pair at
  all (`2026-12-16-the-archive-pair-belongs-to-the-archive-action.md`).

**What it leaves.** Two admins editing *other* columns of one animal is last-write-wins:
`tasks/open/two-admins-editing-one-pet-is-last-write-wins.md`. A ceiling comment at the `where` in
`updateServerPet` points there.

**Optional, not required.** The token is optional so that callers other than the admin table (and
the many tests that call the actions with two arguments) keep working. Leaving it out means the
pre-click check is skipped, not that the write is unguarded: the read-to-write guard still applies.
It is a concurrency control, not an authorization one, so a caller who omits it gains nothing it
could not get by sending the stored status.

Pinned by `tests/integration/adminPetEditsReadTheDatabase.test.ts` ("a screen that was already
stale…"), `tests/components/petTableControllerConfirmsWrites.test.ts`, and, against PostgreSQL,
`tests/integration/db/pets.postgres.test.ts` ("cannot undo an approval").
