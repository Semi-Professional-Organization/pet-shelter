# Text with a NUL is still refused outside an audit entry's details

**Status:** ASSERTED · opened 2026-12-23 · read in the code while fixing #368 and in the review of
PR #487, not run on PostgreSQL

`auditLogCreateData` in `src/lib/domain/auditLog.ts` drops the characters PostgreSQL refuses from an
entry's details, but not from its other columns. A text column refuses a NUL too. Found so far:

- **A refused sign-in.** `loginAction` in `src/actions/auth.ts` requires the email to be a string, not
  an address, and writes it as `actorEmail` and `targetId`. The entry would be lost. No account can
  have such an email, so nobody gets in this way.
- **A deleted file.** `DELETE` in `src/app/api/upload/route.ts` accepts any name without a slash and
  writes it as `targetId`. The entry would be lost.
- **A meet and greet.** `scheduleInterviewSchema` in `src/lib/validations/application.ts` does not
  clean the location or the instructions, which are saved in the review notes. The save itself would
  fail, each time, until the character is removed.

**Settles when:** the first two refuse such text before they act on it, and scheduling drops it as the
review notes do, each with a test.
