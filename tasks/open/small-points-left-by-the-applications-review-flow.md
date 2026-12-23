# Small points left by the applications review flow

**Status:** open · opened 2026-12-23 · from code-review pass 3 of pull request #463, read in the code

Two of the three points were fixed on 2026-12-24 with the review dialog's change for #364. This is left:

- **A donations export can replace the audit trail's warning.** In `AuditLogViewer.tsx` the audit
  export stays enabled while a donations export waits, and both share one notice.

**Settles when:** the two exports no longer share a notice, or the owner declines it here.
