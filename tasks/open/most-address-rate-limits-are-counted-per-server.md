# Most address rate limits are counted by each server instance on its own

**Status:** open · opened 2026-12-23 · read from the code

Only staff access requests, the alert they send to Super Admins, and volunteer applications count in
the database. Every
other limit on a network address counts in the memory of one server instance (`checkRateLimit`): staff
sign-in, sponsor sign-in and sign-up, accepting an invitation, adoption applications and tracking.
Vercel can run several instances, and each keeps its own count, so a caller whose requests are spread
over them gets the limit once per instance. A restart clears the count.

The one that matters most is staff sign-in: 20 attempts a minute for one network address is really 20
for each instance.

Moving one is a small change (`{ shared: true }` on `checkAddressRateLimit`), but it adds a database
read and a short transaction to each attempt, and it fails closed: when the database answers with an
error, or the write waits more than 3 seconds, the action refuses. The read has no timeout, so a
database that accepts it and never answers holds the request until the function's own limit. Whether
each form should behave that way is a decision for that form.

**Settles when:** each limit has moved to the shared table, or a decision entry records which ones
stay per instance and why.
