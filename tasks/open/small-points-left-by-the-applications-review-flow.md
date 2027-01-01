# Small points left by the applications review flow

**Status:** open · opened 2026-12-23 · from code-review pass 3 of pull request #463, read in the code

The notes point and one of the two comments were fixed on 2026-12-24 with the review dialog's change for
#364. This is left:

- **A donations export can replace the audit trail's warning.** In `AuditLogViewer.tsx` the audit
  export stays enabled while a donations export waits, and both share one notice.
- **A comment is not exact.** The one on `ExportNotice.brief` in `src/hooks/useAuditLogController.ts`
  leaves out the two "nothing to export" notices.

**Settles when:** both are fixed, or the owner declines it here.
