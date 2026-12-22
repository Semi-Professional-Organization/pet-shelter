# Production content and settings still need the hand edits the tax-receipt removal left

**Status:** open · opened 2026-10-20 · restated 2026-12-23, when the rest of #239 was folded in

The shelter is not a registered society, and the code that said otherwise is gone: every sub-issue
of #239 is closed, and the reasons are in
`tasks/decisions/2026-11-05-a-reconciled-gift-earns-an-acknowledgement-not-a-tax-receipt.md` and
`tasks/decisions/2026-11-05-receipt-tax-columns-are-dropped-not-archived.md`. What is left cannot be
done by a merge, because the live site reads its content from the database and
`src/data/faqs.json` only seeds a fresh one
(`tasks/decisions/2026-09-03-faq-cms-replaces-the-json-catalog.md`).

- **FAQs.** The owner reported on 2026-11-05 that faq-005, the tax-deductibility question, is off
  production; no session has read the live `/faq` to confirm it. Two fixture questions are not there
  either. The drop-off one (faq-025) needs its address and hours checked first. The DuitNow one
  (faq-024) waits for the real account in
  `tasks/open/the-shelter-bank-account-is-not-confirmed.md` (#282).
- **Transparency data.** If the sample ledger was ever seeded into production, its
  `tax_receipts_issued` impact stat and "filed with ROS" report summaries are still in the database.
  The baseline file no longer carries them.
- **Configuration.** Nothing in `src/` reads `ROS_REGISTRATION_NO`. It can be deleted from Vercel and
  from `.env.production.enc`.
- **README.** Its giving section still advertises "LHDN Tax e-Receipts" and an "LHDN & ROS CSV
  Export Engine", which the same file's opening says the site does not have.

Internal names (the `DONATION_RECEIPT` email template, the `DonationReceiptEmail` audit entity, the
`--receipt-*` tokens, `receiptNumber`) are kept on purpose: renaming them changes how old audit rows
read, for no visible difference.

**Settles when:** `/faq` on the live site shows no tax-deductibility question and carries the
drop-off one, `/transparency` there makes no tax-receipt or ROS claim, the variable is gone from
Vercel and the encrypted file, and the README section matches the site. The DuitNow question is
settled with #282, not here.
