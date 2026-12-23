# An edit of an older copy of an animal is refused, and every admin write returns the stored one

**Decided:** 2026-12-23 by the owner ("yes approve all recommendation"), for #335

Two admins could open one animal, and the second save put the first admin's text back, because the
form submits every field and only the status was compared. Now:

- **An edit names its version.** `Pet.updatedAt` is the row's version. The form sends the one it
  opened with, `updatePet` refuses a different one, and the write matches on it as well, which covers
  a save made between the action's read and its write. The gallery, main photo and QR are columns of
  the same edit, so they are covered.
- **The whole edit is refused**, whatever was changed: an approval, an archive or another edit. The
  form stays open with the typed text and says to copy what is needed and open it again.
- **Status changes and archiving are not version-checked.** They write only their own columns, so
  they keep their rules from 2026-12-16 and are not refused for another admin's edit.
- **Every write returns the stored animal, and the table's row takes all of it.** The version alone
  is not enough: after B saves a description and A changes the status, A's row would hold the new
  version beside the old description, and A's next edit would pass the check and erase B's text. A
  refusal because the screen was stale returns the stored animal too, so the form opened next starts
  from it.
- **An edit waits for the server.** The form used to close at once and the row to show the edit
  before it was stored, so a refusal lost the text. The row still shows the edit's status at once, so
  a status change sent from the row while the edit is unanswered names the right one. A new animal is still shown at once: sending one
  again after a lost answer would store it twice. Edit is disabled on a row while a write of its own
  is in flight, since that row is not a stored copy.

This amends two entries. `2026-12-16-admin-pet-writes-carry-the-status-the-screen-showed.md` chose the
status over `updatedAt` because the table never took the server's copy back; now it does, and the
status check stays for status changes. `2026-10-20-the-pet-form-locks-save-until-it-opens-again.md`
said a handler may reject only when nothing was saved; an edit whose answer never arrived now rejects
as well, and says so, because its retry names an old version and is refused rather than repeated.

**A photo email is not dropped by an old form (#384).** A form opened before the animal was archived or
restored is refused with the rest, so its photo is not saved without the email the admin asked for.
The third case, a member who lost the permission to email, stays accepted in
`2026-12-23-a-photo-email-needs-the-permission-to-send-email.md`. The form of an archived animal keeps
offering no email. The agent working on the notification emails reported the owner's agreement to both on
2026-12-24.

**Accepted limits.** A caller that sends no `updatedAt` key is not checked, so an admin page open
during the deploy keeps working. The version is a clock to the millisecond, so two saves in one
millisecond look alike. With no database a row has no version. Text typed after Save is pressed is
lost when the save succeeds and the form closes.

**Not taken:** merging the two edits field by field, which needs the form to know which fields its
admin touched, and last-write-wins recorded as acceptable.

Pinned by "two admins editing one animal (#335)" in
`tests/integration/adminPetEditsReadTheDatabase.test.ts` and, against PostgreSQL, in
`tests/integration/db/pets.postgres.test.ts`; and on the screen by
`tests/components/petTableControllerConfirmsWrites.test.ts` and
`tests/components/petTableRefusedEdit.test.tsx`.
