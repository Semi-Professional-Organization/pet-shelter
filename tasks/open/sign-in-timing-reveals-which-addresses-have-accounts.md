# Sign-in timing reveals which addresses have accounts

**Status:** open · opened 2026-12-17

Found by #322's review; the code is the same on `main`. `loginAction` in `src/actions/auth.ts`
checks the password with scrypt only when the address has a `users` row
(`user ? await verifyPassword(...) : false`). An unknown address skips the hash. The reply is the
same text either way, but the time is not: in a probe of the real `loginAction` with a wrong
password, a known address took 87–99 ms and an unknown one 0.2–0.3 ms. So one sign-in attempt
per address tells anyone whether it has a row: a staff member, an invitee, a suspended account
or an access request. The sign-in budgets (20 attempts a minute per source address and 5 per
email, both held per server instance) still allow tens of addresses a minute from one source.

This is a faster way to learn what #322's request form avoids saying in its replies
(`tasks/open/the-public-access-request-form-has-known-limits.md`, items 3 and 4). While it stays
open, nothing else on `/admin/login` can hide who has an account.

Fix sketch: when no row is found, verify the password against a fixed dummy hash computed once
per process, so both paths cost one scrypt.

**Settles when:** an unknown address costs the same scrypt as a known one, with a test that
fails if the no-row path skips it, or a decision entry accepts the difference.
