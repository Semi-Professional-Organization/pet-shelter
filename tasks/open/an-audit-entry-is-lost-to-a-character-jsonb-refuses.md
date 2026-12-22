# An audit entry is lost to a character jsonb refuses

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 4 of PR #365, read in the code

`recordAuditLog` writes an entry's details to a jsonb column, which refuses a NUL or half of a
surrogate pair (what a length limit can leave of an emoji). The insert runs after the change it
records, so the change stands with no record of who made it. Since #369 the server log says that an
entry of that kind was lost, but not whose.

PR #365 drops both characters from a decision's review notes and message. Other text still reaches an
entry as typed: a meeting's location and instructions and a home visit's notes in
`src/lib/validations/application.ts`, and any free text other actions put in their details.

**Settles when:** `auditLogCreateData` in `src/lib/domain/auditLog.ts` cleans every string it stores,
with a test against PostgreSQL that such an entry is written.
