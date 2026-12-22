# A kept message to an applicant is hard to read back

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 1 of PR #365, read in the code

A decision's audit entry keeps the message a reviewer wrote to the applicant, but the audit viewer
is a poor place to fetch it from:

- `src/hooks/useAuditLogController.ts` loads the 250 newest entries of every kind, and its search and
  CSV export work on those only. An older decision shows as "No audit records found", though its row
  is in Postgres.
- `src/components/admin/AuditLogViewer.tsx` prints details as JSON, so line breaks and quotes come
  out escaped and need fixing by hand before the text is sent again.

**Settles when:** staff can find an application's entries whatever their age, and read the message as
it was typed.
