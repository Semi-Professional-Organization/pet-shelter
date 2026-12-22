# A photo email needs the permission to send email

**Decided:** 2026-12-23 (#274)

Saving a pet needs `MANAGE_PETS`. Emailing its sponsors about photos the save adds now needs
`SEND_SHELTER_EMAIL` as well. `updatePet` enforces it. The pet form follows the same permission, but
only so that it does not offer an email nobody will send.

**Ignored, not refused.** Without the permission the action drops the notify option whole and saves
the pet, so a note that would fail validation does not stop the save either. The issue asked for the
save to succeed, and the photo is the part an Animal Manager is there to add. A member demoted while
the form is open loses their note without being told; the window is one open form.

**What it costs.** Only the save that adds a photo can email about it. Today only a Super Admin holds
both permissions, so sponsors hear nothing about photos an Animal Manager adds, and nobody can send
that email afterwards. The form says so in place of the option. For an archived animal it says
that instead, whoever saves: the dispatcher never emails about one. It says so rather than only hiding
the option, because the row can be out of date, and an email dropped unseen cannot be sent later.

**Not chosen:**
- Granting Animal Managers `SEND_SHELTER_EMAIL`: it also opens the settings section and its test
  email.
- Queueing the email for someone who may send it: the issue allows it, but it is a new feature.

**Reverse it if** the shelter wants Animal Managers to email sponsors: a permission of its own for
photo updates would do that without the settings section.
