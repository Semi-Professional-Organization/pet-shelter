# The volunteer form's tests expect the old rate-limit queries

**Status:** open · opened 2026-12-23

Pull request #442 (the volunteer form) and the change that made a refused rate-limit check read only
(#285) were written side by side. Git may merge them without a conflict and leave
`tests/integration/volunteerApplicationIntake.test.ts` failing. Its stand-in for the database:

- has no `$transaction`, which an admitted check now uses, and no `$executeRaw`;
- answers every `$queryRaw` with a row, which the new first read takes to mean "the limit is spent";
- is expected to see exactly two `$queryRaw` calls for two limits, where there are now two reads and
  two writes.

Whichever of the two merges second has to update that file. `arrangeDatabase` in
`tests/unit/security/sharedRateLimit.test.ts` shows a stand-in that tells the read from the write.

The form's limit of 10 per email every ten minutes should stay: each stored application sends an
email, so unlike the one removed from access requests it bounds something real.

**Settles when:** both changes are on `main` and that file passes there, or #442 is closed.
