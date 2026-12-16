# An optimistic save resolving is not the server confirming it

**Learned:** 2026-12-16

The brief for #273 said to delete removed photos "after `onSave` succeeds". `PetFormDialog`'s
`onSave` is the admin table's handler, which applies the change locally and resolves at once. The
Server Action runs afterwards in the background with its own rollback
(`tasks/decisions/2026-10-20-the-pet-form-locks-save-until-it-opens-again.md`). Deleting there
would have deleted before any server answer. A refused save would then roll the row back to a
record pointing at files already gone, and the same PR added two new kinds of refusal (a stale
screen and an outage).

The irreversible step belonged where the server's answer arrives: the controller's `.then`, on an
explicit `success: true`.

**Rule:** before attaching an irreversible side effect to "after the save succeeds", find out
which promise that is. In this admin console a dialog's handler resolving means "applied locally".
Only the Server Action's result means "stored". Put deletes, emails and anything else you cannot
undo behind the latter, and test that a refused save leaves them undone.
