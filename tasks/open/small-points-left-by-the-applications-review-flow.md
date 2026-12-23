# Small points left by the applications review flow

**Status:** open · opened 2026-12-23 · from code-review pass 3 of pull request #463, read in the code

1. **Notes typed and then undone can still overwrite newer ones.** `ApplicationDetailDialog.tsx`
   compares the notes box with the board's current copy. If the reviewer types and undoes an edit, and
   the board then refreshes with a colleague's note, the old text counts as a change and is sent.
   Clearing `enteredNotes` when it equals the board's copy fixes it.
2. **A donations export can replace the audit trail's warning.** In `AuditLogViewer.tsx` the audit
   export stays enabled while a donations export waits, and both share one notice.
3. **Two comments are not exact.** The one above `enteredStatus` says untouched notes are saved; they
   are left out. The one on `ExportNotice.brief` leaves out the two "nothing to export" notices.

**Settles when:** each point is fixed, or the owner declines it here.
