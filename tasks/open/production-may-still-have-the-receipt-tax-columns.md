# Production may still have the receipt tax columns, and confirming a gift may fail there

**Status:** open · opened 2026-12-23 · from reading the records for the Better Auth migration

#276 stopped the code writing `donations."taxDeductibleRef"` and `"shelterRegistrationNo"`, two required
columns, and shipped SQL to drop them: `prisma/migrations/manual/20261105_drop_receipt_tax_columns/`.
Its description says `expand.sql` must run in production before the merge, "or every reconciliation
fails with 23502".

It merged without that step. A query that day had found no `donations` table in production, so there
was nothing to run it on (#251). On 2026-11-11 a second check found all 27 tables there, and #279 was
closed noting that the first query most likely reached another database. It also says the column
definitions were not checked. No later record says that any of that folder's files was run.

If `expand.sql` was not, confirming a gift in the admin console fails in production. If `migration.sql` was not,
the columns still hold whatever identity card numbers donors typed before 2026-11-05. Agents do not
read production, so neither is confirmed.

**Settles when:** the owner runs `npm run db:check-drift` from the main checkout, on an up-to-date
`main`. "No drift" closes this. `DROP COLUMN` lines for `donations`, `donation_pledges` and
`pet_sponsorships` mean `migration.sql` was not run; they do not say whether `expand.sql` was. Either
way, follow that folder in order: `precheck.sql`, `expand.sql` (safe to repeat), a snapshot, then
`migration.sql`. The #276 code is long live, so `expand.sql` can run at once.
