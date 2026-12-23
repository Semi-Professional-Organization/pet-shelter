# A photo email can be dropped by an out-of-date screen

**Status:** ASSERTED · opened 2026-12-23 · narrowed 2026-12-23 by #335 · read from the code, not reproduced

Only the save that adds a photo can email sponsors about it, and `updatePet` answers plain success
whether or not the email will go out. One case is left: the member lost `SEND_SHELTER_EMAIL` after the
page loaded, and the option they ticked is ignored (accepted in
`tasks/decisions/2026-12-23-a-photo-email-needs-the-permission-to-send-email.md`).

Two more are gone since #335: a form opened before the animal was archived or restored is now refused
as an older copy, so the photo is not saved without its email either.

The fix: `updatePet` says when a requested email was not scheduled, and the table shows it.

**Settles when:** a save that drops a requested email says so, or the owner accepts the loss.
