# Old audit rows may still show a donor's NRIC

**Status:** open · opened 2026-11-05 · narrowed 2026-12-23

Found by the review of #249/#250 and declined there as out of scope. #251 dropped the tax columns
and the DTO fields, but the audit-trail CSV and the audit viewer print each entry's full `details`
JSON, which for a row written before 2026-10-13 can hold a donor NRIC. The receipt feature was never
live, so production rows should hold none; #251's `precheck.sql` reports the count
(`audit_rows_with_nric`). Decide whether old `details` need redacting on read if it is above 0.

Two display defects this entry also held are now with the entries that cover the same thing: a
failed or incomplete export shown as success is §2 of
`tasks/open/admin-console-loose-ends-from-the-role-sweep.md` (#168), and the export notice cleared by
an earlier timer is in `tasks/open/two-admin-ui-timers-outlive-their-context.md` (#350).

**Settles when:** the audit NRIC count is known, and redaction is decided if it is not 0.
