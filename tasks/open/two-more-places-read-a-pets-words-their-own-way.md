# Two more places take a meaning from a pet that staff did not give it

**Status:** open · opened 2026-12-23 · noticed beside the tag work in the family "Public pet pages",
and left out of it because both are outside the public pet pages

1. **Every new pet starts with the tag "Friendly".** `PetFormDialog.tsx` fills "Vaccinated" and
   "Friendly" into the form for a new animal. The match quiz rewards "Friendly" as an easy
   temperament, so an animal whose tags nobody looked at scores like one staff know to be gentle.
2. **The sponsor view shows "Ongoing care" for any medical note.** `src/lib/domain/sponsorAccess.ts`
   adds the badge whenever `medical.specialNeeds` has text, so "Sensitive stomach, otherwise well"
   reads as an animal under care. The quiz stopped reading the note that way; it now uses the status
   and the tag "Under Veterinary Care".

Both were read in the code, not seen on the site.

**Settles when:** the form's preset is the owner's choice or gone, and the badge follows the same
signs of care as the quiz, or either is accepted and moved to `tasks/decisions/`.
