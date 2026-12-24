# The legacy admin cookie is removed, and its secret with it

**Decided:** 2026-12-23, by the owner (decision 3 of `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`,
"yes to all three"). What happens to the secret is the implementing session's call.

## What changed

`verifyAdminSession()` had two ways in: the signed session, and an `admin_session` cookie equal to
`ADMIN_SECRET_KEY`. The second is gone. It authorized pet writes and uploads as a full ADMIN, with
no expiry, no person behind it and no way to revoke it. Better Auth would not have known it existed,
which is why it goes before the switch.

Nothing in the repository ever issued that cookie, so no screen, script or test of the application
lost a path. Someone outside who set it by hand now gets a 403. The owner accepted that.

`LEGACY_ADMIN_TOKEN_PRINCIPAL` and the `authMethod` field went too. They existed to tell a token's
audit rows from a person's, and every new row now names a person. Old rows keep what they say: the
actor `legacy-admin-token`, or `authMethod` in an upload's details.

## `ADMIN_SECRET_KEY` is retired, not kept

Three options were on the table since 2026-08-28:

- **Drop it (chosen).** Nothing in the code reads it, and its production value sits in
  `.env.production.enc` with a rotation outstanding. Retiring it is cheaper than rotating it.
- **Keep it required at boot.** A deployment would report a missing secret that nothing uses.
- **Keep the accessor, unchecked.** The same as dropping it, with a function left to explain.

A deployment that still sets it is unaffected: nothing reads it and nothing logs it. Its published
development default stays on the refused list, because it is still in git history and long enough to
pass as a `SESSION_SECRET`.

`2026-10-27-only-the-session-secret-can-stop-the-boot.md` stands. `ADMIN_SECRET_KEY` was the last
secret that used its "log it, keep serving" half; the mechanism and its tests stay because
`BETTER_AUTH_SECRET` (the plan's step 3) will need them.

## Reversible, and why someone might

If a machine needs to upload without a person, give it its own member and session, or a token that
can expire and be revoked. Restoring this cookie would bring back all three faults.

## Left for the operator

- **Check the older production deployments.** Each keeps the code and the variables it was built
  with, so one from before this change (#377) still accepts the cookie at its own address, and changing the
  dashboard does not reach it. Confirm that Vercel's Deployment Protection covers those addresses, or
  delete the deployments once they are no longer wanted for a rollback.
- Delete `ADMIN_SECRET_KEY` from the hosting dashboard once this is deployed, and drop its line from
  `.env.production.enc` the next time that file is re-encrypted. Neither is urgent.
