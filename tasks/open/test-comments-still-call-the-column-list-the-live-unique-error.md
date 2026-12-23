# Test comments still call the column list the live unique error

**Status:** open · opened 2026-12-23 · found by the second review of #485

The Postgres suite showed on 2026-12-23 that the adapter names the index in a unique violation
(`constraint: { index: "donation_pledges_pledgeRef_key" }`) and gives no column list. #485 corrected
the module, its fixture and that suite. Four places still describe the column list as what the
live server sends:

- `tests/unit/donationPledgeRefGuard.test.ts`: the block above `adapterViolation`, and the errors
  it builds.
- `tests/unit/sponsorshipLedgerWriteRecovery.test.ts`: the comment on `COLLISION` says it was
  captured from a live server and observed again.
- `tests/unit/uniqueViolation.test.ts`: the comment on the compound index case says the adapter lists
  the fields. The file's header is right as it stands.
- `tests/unit/auth.test.ts`: the `uniqueViolationOn` helper builds a column list and calls it the
  adapter's shape.

No caller gets a wrong answer: `uniqueViolationOn` reads both shapes, and both are tested. The cost
is a maintainer who trusts the comments and removes the index name path.

**Settles when:** the two ledger suites and the access-request test build their collision in the observed shape, and the comments
call the column list the other shape a driver may send.
