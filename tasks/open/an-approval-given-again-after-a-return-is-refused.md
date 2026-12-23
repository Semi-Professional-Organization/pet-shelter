# An approval given again is refused if an earlier family returned the animal

**Status:** ASSERTED · opened 2026-12-24 · from code-review pass 1 of pull request #517, read in the code

A second approval for an animal is refused while another application is approved and the animal is
Adopted. Nothing withdraws an approval when an animal is returned, so an old one can stand for years.

So: Aisha is approved for Nova, and Nova comes back and is set to Available. Ben is approved, and Nova is
Adopted again. A reviewer moves Ben's application back to Under Review to correct something, and approves
it again. That is refused in Aisha's name.

Nothing is lost, and the refusal says what to do: set Nova to Available first. Until the approval is
saved again, though, the site offers Nova for adoption.

**Settles when:** the owner accepts it, or a return withdraws the old approval, or the animal's record
says which application it was adopted through.
