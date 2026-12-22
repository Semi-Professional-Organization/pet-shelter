# Sponsorship off leaves three questions for the owner

**Status:** OPEN · opened 2026-12-22 · raised by `/code-review` of the #338 flag branch, read from the code

`SPONSORSHIP_ENABLED` (`tasks/decisions/2026-12-22-sponsorship-is-off-behind-a-server-flag.md`)
was built as #338 specifies. Review found three places where the issue's own requirements pull
against each other. Each was declined as out of scope, because only the owner can change what
the issue asks for:

1. **The "Spay / Neuter Surgery Sponsorship" gift tier still shows on `/donate`**, with the
   description "Sponsors veterinary sterilization surgery…". The acceptance criterion says no
   sponsor text anywhere. The tier was left because "sponsor" here means funding a surgery,
   and `submitDonationPledgeAction` records the catalogue name on every gift. A label that
   changes only while the flag is off would show donors a name different from the one their
   pledge records. Renaming it in `src/lib/domain/sponsorshipTiers.ts` would change the name
   recorded on new gifts. The e2e test "prices each sponsorship tier" clicks this label.
2. **A recurring sponsorship pledge cannot be cancelled while the flag is off.**
   `cancelRecurringPledgeAction` is guarded, as #338 asks, and its only screen,
   `/sponsor/dashboard`, answers 404. Nothing is charged automatically, because pledges are paid
   by bank transfer, but a cancelled pledge stops counting towards the sponsor's standing, and
   that cannot happen until the flag is back on.
3. **Answered 2026-12-22: pending sponsorship pledges keep their screen.** #338 hid the queue on
   `/admin/donations`, which left staff nowhere to settle a pledge transferred before the
   switch-off. The owner chose on #354 to keep it visible whatever the flag says.

**Settles when:** the owner answers points 1 and 2. The answers that need code are: (1) rename the
tier, or show a different label while the flag is off; (2) leave the cancel action open. The
answer that needs none is to accept the gap and say so in the decision entry.
