# Small points left by the check of what a reviewer saw

**Status:** open · opened 2026-12-24 · from the reviews of pull request #517, read in the code

1. **Scheduling can still be refused for a colleague's note.** The owner's rule is to refuse only when the
   status changed. The guarded write in `changeInDatabase` also needs the notes as read, so a note saved
   in the moment between its read and its write refuses the meeting. Trying again works.
2. **The later of two approvals at the same moment is not shown its new status.** Its application has just
   been closed. The refusal names the other applicant, and only the board shows Rejected.
3. **The text for a lost answer cannot settle a message.** It says to check the status and the notes. A
   save that only sent a message changes neither, so the reviewer may send it twice.
4. **`findServerApplicationByIdAsync` has no caller left** outside tests. Its cases in
   `tests/integration/trackingLookupReadsTheDatabase.test.ts` should move to the reader the site uses.
5. **An edited second try after a lost answer blames somebody else.** If the first save did go through and
   the reviewer changes the text before trying again, the refusal says "someone else changed this
   application". The stored values are shown and saving again works.
6. **The Schedule tab's advice needs the email box ticked.** It says to save an unsaved message on the
   Review tab first. With the box unticked, a save neither sends the message nor keeps it.
7. **A page from before a deployment is told its answer was lost.** When the server no longer knows the
   action, nothing ran and only a reload helps, but the text says the change may have been saved.
8. **A second try after a lost answer says "No email was sent, because the status did not change".** The
   first try may have sent one. The text is older than #517.
9. **A computer whose clock runs fast can have the form's own visit time refused.** Before ten the form
   offers the present minute, and the server allows no difference.
10. **Two leftovers in the code.** An invalid home visit request answers with raw validation JSON, which the
    form cannot cause. The comment on `ApplicationChange.nextStatus` says it is never given an earlier
    status, and `assertAsSeen` gives it the one the reviewer saw.

**Settles when:** each point is fixed, or the owner declines it here.
