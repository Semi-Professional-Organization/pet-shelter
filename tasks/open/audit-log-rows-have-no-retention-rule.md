# Audit log rows have no retention rule

**Status:** open · opened 2026-12-24 · from #346

Nothing ever deletes a row of the audit log. Some rows hold the details of people who never became
staff, adopters or donors here: the email of everyone who asked for staff access, and the name and
email of everyone declined, or approved or invited and never seen again. The request itself is deleted after 31 days
(`../decisions/2026-12-24-access-requests-are-deleted-after-31-days.md`), and these copies stay.

One period for the whole log may not suit every row. Money and adoption records have reasons to be
kept that a declined request does not.

**Settles when:** the owner decides how long audit rows are kept, by kind if need be, and either a job
deletes or blanks them after that period, or a decision entry says that they are kept and why.
