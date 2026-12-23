# A failed sponsorship read is reported as the donation ledger

**Status:** open · opened 2026-12-24 · found by the third review of #485

The donations export makes two reads: the donations, then `sponsorshipReceiptNumbers`, which asks
`pet_sponsorships` which receipts belong to a sponsorship. If the second fails, the export refuses, as
it should. `fetchDonationReceiptsAction` (`src/actions/donations.ts`) returns that error without saying
which read failed, and `useAuditLogController` puts "Could not read the donation ledger:" in front.

Nothing wrong is exported. At worst, the person who looks into it starts with the wrong table. The raw
error text after the colon still names the real one.

**Settles when:** the message says that the export could not tell gifts from sponsorships when the
second read is the one that failed, pinned by a case in `tests/integration/donationReceiptExport.test.ts`.
