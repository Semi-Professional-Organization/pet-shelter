# Staff sessions are Better Auth's, behind our own functions

**Decided:** 2026-12-23, building step 3 of `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`

- **The library's HTTP route is not mounted.** It would accept a sign-in that skips our limits, audit
  log and published-password refusal.
- **We write the session cookie, not the library's `nextCookies` plugin.** The plugin ignores a failed
  cookie write and still reports a sign-in. Both ways were run in a real Server Action on Next 16.5.3,
  and both worked.
- **The cookie has a new name, `hope_staff_session`, the same everywhere.** The library would add
  `__Secure-` in production only, and the proxy, the gates and the tests would each have to know that.
  The old cookie had no prefix either. `Secure` is set in production as before.
- **A member who is not ACTIVE is refused before a session is written**, in the library's session hook, so
  no later way of signing in can skip it.
- **The member is still read again on every guarded request.** Suspending deletes the sessions, but the
  emergency runbook suspends by SQL, and a sign-in can be in flight.
- **The sealed-cookie code is deleted now, not in step 5** as the plan said. Nothing calls it, and a
  leftover `unsealSession` is a way for a cookie nobody can revoke to be accepted again. A rollback
  promotes the previous build, which carries its own copy.
- **`userStore.ts` keeps only the demo accounts.** Its lookups had two callers, sign-in and the DAL, and
  both now read the auth store. Kept, it would be a second offline user store that sign-in ignores.

**Given up:** sign-in used to name its columns so that it survived code deployed ahead of a migration.
The library reads every `users` column the Prisma schema lists, at sign-in and on every session read.
From here on a new `users` column must be in production before the code that adds it.
