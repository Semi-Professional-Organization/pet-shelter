# Small points left by the review of the volunteer form

**Status:** open · opened 2026-12-23 · from the second review pass of #473, on `ce5a00e9`

All seven are Low. The review rule ends a review that finds nothing above Low, and a fix to code would need
another pass. If the owner's check of the Malay changes `VolunteerForm.tsx`, fix them in the same commit.

1. **A failed delete that fails again is not read aloud.** In `VolunteerApplicationList.tsx`, `setError(null)`
   runs inside the transition, so the old message stays until the second answer and the alert never leaves
   the page. Call it before `startDeleting`. Seen in a test of the real component.
2. **The form's failure box outlives a press of Send that sent nothing.** In `VolunteerForm.tsx`,
   `setOutcome(null)` runs only when the fields are valid. After a failed send, a phone number typed wrong
   shows its own message and still "wait a few minutes". Clear it when the fields are not valid too. Seen in
   a test of the real component.
3. **A delete whose answer is lost leaves no audit entry.** The row goes, the retry says "already deleted",
   and neither step writes the entry. The other deletes in the repository also write theirs outside the
   transaction. Add a `ceiling:` comment, or write both in one transaction. By reading.
4. **"03-7876 5432-33" still becomes a link**, to a number with two digits too many. Only the slash form was
   fixed. Say so in the `ceiling:` comment of `dialable`; a hyphen cannot be refused, because people write
   their number with one. By reading.
5. **Three comments are out of date.** `src/lib/email.ts` (the pet photo email) quotes the adoption filter of
   the audit log without its exception for volunteer applications. `src/lib/volunteerFormUrl.ts` says that
   the server-side getter calls `isUsableFormUrl`; only `AdminShell.tsx` does. `src/lib/validations/settings.ts`
   line 35 calls the Google Form settings "Volunteer intake". The last two go with #265.

**Settles when:** each point is fixed, or gone with #265.
