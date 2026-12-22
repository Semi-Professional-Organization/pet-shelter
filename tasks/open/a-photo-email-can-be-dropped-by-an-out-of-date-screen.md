# A photo email can be dropped by an out-of-date screen

**Status:** ASSERTED · opened 2026-12-23 · found by review of #274, read from the code, not reproduced

Only the save that adds a photo can email sponsors about it, and `updatePet` answers plain success
whether or not the email will go out. So when the pet form's copy is out of date, the email is lost:

- The animal was archived after the form opened: the admin ticked the option, and the dispatcher
  returns `pet_archived` with no audit entry.
- The animal was restored after the table loaded: the form says sponsors will not be emailed while it
  is archived, and sends no option, though the server would have emailed them.
- The member lost `SEND_SHELTER_EMAIL` after the page loaded: the option is ignored (accepted in
  `tasks/decisions/2026-12-23-a-photo-email-needs-the-permission-to-send-email.md`).

One fix covers the first and last: `updatePet` says when a requested email was not scheduled, and the
table shows it. The second needs the option offered on an archived row too.

**Settles when:** a save that drops a requested email says so, or the owner accepts the loss.
