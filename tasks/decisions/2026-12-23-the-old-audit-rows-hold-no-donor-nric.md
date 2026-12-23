# The old audit rows hold no donor NRIC, so nothing is redacted

**Decided:** 2026-12-23, by the owner · closes issue #256

## Context

The audit export and the audit viewer print an entry's whole `details`. A receipt entry written
before 2026-10-13 could hold a donor's NRIC there. `tasks/open/admin-donation-export-loose-ends.md`
asked for the count (`audit_rows_with_nric` in #251's `precheck.sql`) and, if it was not 0, for a
decision on redacting old `details` when they are read.

## What was found

The owner ran the count on production on 2026-12-23: 3 rows, all `DONATION_RECEIVED`, the first at
2026-09-14 13:35:45 and the last at 16:01:08.

That is the number, and the first and last time, of the three Playwright test receipts in
`tasks/decisions/2026-09-18-e2e-test-receipts-removed-counter-kept.md`. Their donors are
`e2e-*@example.test`, and that decision kept their audit rows on purpose. The rows were matched by
count and by times. Their receipt numbers were not read.

## Decision

No redaction, and issue #256 closes. The rows are test data, and no form has taken a donor's NRIC
since #253.

The two display defects that the entry once held are fixed: #463 gave the export notice a tone, and
tied its timer to the notice on screen.

## What would reverse this

A row in `audit_logs` whose `details` hold the NRIC of a real donor.
