# The archive pair belongs to the archive action, not to the pet form

**Decided:** 2026-12-16

`isArchived` and `deletedAt` are set by `toggleArchivePet` (and `deletePet`, which calls it) and by
nothing else. Neither `petFormSchema` nor `petEditSchema` declares them, so a create or an edit
payload that carries them is parsed without them. `mergePetEdit` keeps the stored pair,
`buildNewPet` starts every new record active, and `buildPetUpdatePayload` does not write the two
columns. `PetFormDialog` resolves with `petEditSchema` and loads neither key.

**Why.** The dialog has no control for either key, yet it round-tripped both from the row it
opened. A row that went stale after another admin archived the animal therefore submitted
`isArchived: false, deletedAt: null` and republished it (#306). The two keys were also resolved
independently, so a Server Action payload could produce an archived animal with no timestamp, or
send an unparseable `deletedAt` to `new Date(…)` (#305). Writing the stored `deletedAt` back on
every edit also truncated it to the second, because `mapDbPetToPet` reads it through
`Date.toString()`.

**What the ledger asked for, and what this does instead.** The #305 entry asked for a refinement
that ties the two keys together, plus a `deletedAt` validated as a timestamp. That would still
accept `{ isArchived: false, deletedAt: null }`, a consistent and valid pair, which is exactly what
the stale dialog sent. So it would not have stopped a stale screen from un-archiving an animal.
Taking the pair out of the form contract settles both entries: an edit cannot set one key without
the other because it cannot set either, and an invalid `deletedAt` never reaches `new Date`. Both
are pinned in `tests/unit/petEdit.test.ts`, `tests/integration/adminPetEditsReadTheDatabase.test.ts`
and, against a real column (the millisecond survives an edit),
`tests/integration/db/pets.postgres.test.ts`.

**Fences removed.** `tests/unit/petEdit.test.ts` pinned "takes a submitted archive state and
timestamp", and `tests/unit/petHistory.test.ts` pinned that the update payload carries every scalar
column. Both asserted the behaviour #305 and #306 name as the defect. They now assert the
opposite, and each says why in a comment.

**Reversible by:** restoring the two keys to `petEditBaseSchema` and the update payload. A reason
to do that would be a form control for archiving, which would then also need the version check
recorded in `tasks/open/two-admins-editing-one-pet-is-last-write-wins.md`.
