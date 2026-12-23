# A sign-in attempt with a NUL in its email leaves no audit entry

**Status:** ASSERTED · opened 2026-12-23 · read in the code while fixing #368, not run on PostgreSQL

`auditLogCreateData` in `src/lib/domain/auditLog.ts` drops the characters PostgreSQL refuses from an
entry's details, but not from its other columns. The one found to take unchecked text is the refused
sign-in: `loginAction` in `src/actions/auth.ts` requires the email to be a string, not an address, and
writes it as `actorEmail` and `targetId`. A text column refuses a NUL, so that entry would be lost and
only the server log would say so. No account can have such an email, so nobody gets in this way.

**Settles when:** `loginAction` refuses an email that is not an address before it reads or records
anything, or such an attempt is shown to leave an entry on PostgreSQL.
