# Access requests are kept with no retention rule

**Status:** open · opened 2026-12-16 · from #322

Since #322, anyone can ask for staff access from the public sign-up form. Each request is stored
as a `users` row holding the name, email address and optional note the person typed. The owner
decided that a declined request is kept as a record (status `REJECTED`), and a request nobody
reviews lapses after 7 days but stays in the table as a lapsed `PENDING` row.

Nothing ever removes either kind of row. Over time the table collects the personal details of
people who never became staff, which Malaysia's Personal Data Protection Act 2010 expects an
organisation to keep only as long as it has a purpose for.

**Settles when:** the owner decides how long declined and lapsed requests are kept, and either a
purge exists that removes them after that period, or a decision entry records that they are kept
indefinitely and why.
