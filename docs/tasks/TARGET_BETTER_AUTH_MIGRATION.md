# Target: staff authentication on self-hosted Better Auth

**Status:** approved by the owner on 2026-12-23, with all three decisions answered yes. Step 1 is
done. Step 2 is built: the owner applies its `migration.sql` before its pull request merges. Steps 3
to 5 are not started. Written against `84210c5e`. Claim and kill conditions:
`tasks/open/CLAIM-better-auth-migration.md`.

## What changes, and what does not

Better Auth takes over **how a staff member proves who they are and how that session is kept**:
password sign-in, sessions, sign-out, later password reset and MFA.

This app keeps **what a member may do**: the five roles and permission matrix, the member status
lifecycle, the access-request and invitation flows, audit logging and our rate limits.

**Out of scope:** sponsors (a separate table and cookie, and sponsorship is going behind a flag in
#354), social sign-in, MFA (a later step), and Better Auth's admin and organization plugins.

## Evidence

A throwaway test ran `better-auth@1.7.31` with Prisma 7.10.1 against embedded Postgres, on a copy
of the `users` table with only additions made to it (two roles and two statuses, not all).

| Claim | Result |
|---|---|
| Existing scrypt hashes sign in through a custom `password.verify` | MEASURED, memory and Postgres |
| The existing `users` table works, with additive changes only | MEASURED |
| A suspended member gets no new session, and a deleted session stops working | MEASURED |
| With no database, a seeded account can sign in (memory adapter) | MEASURED |
| `auth.api` works with no HTTP route mounted | MEASURED (sign-in and session read only) |
| Better Auth hashes a password for an unknown address too (no timing leak) | MEASURED: 114 ms against 116 ms for a known one |
| A Server Action's sign-in sets the cookie, and `proxy.ts` can answer 403 from the session | MEASURED on Next 16.4.6 (K5 to K7 in the claim) |

## Design

- **Config** in `src/lib/server/auth.ts` (only `src/lib/server/` may reach Prisma).
  `disableSignUp: true`; `password.hash` and `password.verify` are the current `hashPassword` and
  `verifyPassword`, so new and old hashes share one format.
- **No `/api/auth/*` route.** The browser keeps calling our Server Actions, which call
  `auth.api`. A mounted route would accept sign-ins that skip our rate limits, audit log and
  published-password refusal, because Better Auth's own limits do not apply to `auth.api` and its
  route knows nothing of ours.
- **Callers do not change.** `getCurrentSession` and `getVerifiedSession` keep their shapes and
  read a Better Auth session underneath. The DAL still re-reads role and status from the database.
- **Sessions** live in Postgres, 24 hours as now, with `cookieCache` off so revocation is
  immediate. Suspending or removing a member deletes their sessions.
- **`proxy.ts`** asks for the session instead of unsealing the cookie.
- **No database** (tests, offline development): the memory adapter, seeded from
  `INITIAL_STAFF_USERS`. Production never takes this path.
- **Secrets:** a new `BETTER_AUTH_SECRET`, checked by `assertSecretsConfigured` as a feature's
  secret, with a `disables`: a bad one closes staff sign-in and is logged, and the public site keeps
  serving (`tasks/decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md`).

## Existing protections that must survive

Each needs a test that fails if it is lost.

| Protection | Where it lives now |
|---|---|
| Published seed passwords are refused in production | `loginAction`, `publishedPasswords.ts` |
| Sign-in limits per address and per email | `loginAction` |
| `AUTH_LOGIN_*` audit events, and `lastLoginAt` | `loginAction` |
| Same reply for a pending or rejected request as for a wrong password | `loginAction` |
| A deleted member has no session, even a seeded id | `dal.ts`, `readFallbackAuthState` |
| Stored role is never widened (VOLUNTEER is not STAFF) | `session.ts`, `dal.ts` |
| A 403 status, not a 200, on `/admin/members` | `proxy.ts` |
| **`SESSION_SECRET` stays and is never rotated by this work**: it also derives the field encryption key, signs notification links and keys the shared rate limits | `crypto.ts`, `notificationTokens.ts`, `sharedRateLimit.ts`, `sponsorSession.ts` |

## Steps, one pull request each

1. **Remove the legacy `admin_session` shared secret.** A second way in that no new system would
   see. Done:
   `tasks/decisions/2026-12-23-the-legacy-admin-cookie-and-its-secret-are-gone.md`.
2. **Expand the schema.** `prisma/migrations/manual/20261223_better_auth/` and the Prisma models. No
   behaviour changes. The owner applies `migration.sql` to production **before** merging, because
   `main` deploys on merge. `backfill.sql` ships beside it and waits for step 3. Built:
   `tasks/decisions/2026-12-23-the-better-auth-tables-ship-empty.md`.
3. **Switch sign-in.** The design above. Until step 5, every password write (invitation accepted)
   writes **both** `users.passwordHash` and the account row, and so does the seed. Run `backfill.sql`
   just before merging, and again once the new build is live and the old one has stopped serving, for
   a password set on the old build in between. The Playwright fixture, which signs its own cookie today, signs in for real.
   Everyone signs in once more after the deploy.
4. **Password reset and "sign out everywhere"**, sent through Resend, with the reset also writing
   `users.passwordHash`. This also closes the invited-then-suspended dead end in
   `tasks/open/staff-account-flows-with-no-way-forward.md`, if the owner wants it to.
5. **Contract**, after step 4 has run in production for a while: drop `users.passwordHash` and the
   old session code. The order differs from step 2; see below. MFA (`twoFactor` plugin) can follow
   at any point after step 3.

## What steps 2 to 5 must also do

Found on 2026-12-23 by the step 3 spike and by reading the code. Each was run on a throwaway database
or read in the source. Only step 2 is built.

**Step 2, the schema**

- Done in `prisma/migrations/manual/20261223_better_auth/`; each file's header says when to run it.
- The Preview database needs `migration.sql` as well. Until step 2 merges, every other checkout reports
  the new tables as drift, and a forced `prisma db push` from one of those would try to drop them.

**Step 3, the switch**

- **Owner, before it merges:** set `BETTER_AUTH_SECRET` in Vercel, for production and preview.
  Without it the site serves and no member can sign in.
- **Owner, to try the pull request's preview:** run `backfill.sql` and `verify-backfill.sql` on the
  branch Vercel previews use. Without the copied rows nobody can sign in there.
- Better Auth returns the raw session token with the session. Copy out only id, email, name, role and
  expiry, because the browser keeps what sign-in returns in `localStorage`.
- Set `expiresIn` to 24 hours, `disableSessionRefresh`, and the cookie's name and `secure` flag.
  Left alone, they are 7 days, sliding, and decided by the base URL.
- Better Auth signs in a suspended member, so our own status check stays, at sign-in and on every
  read. It also tells no difference between "wrong password" and "blocked" except by error code.
- `acceptInvitation` starts a session too. It must write the account row in the same write as the
  password, only while the member is still `INVITED`. An upsert, not a create: a create fails on a row
  that is already there, and the person cannot accept.
- The seed and the emergency Super Admin SQL in `RUNBOOK_PRODUCTION_STAFF_ACCOUNT_LOCKDOWN.md` create
  a member with no account row, who could not sign in. Both need one.
- Better Auth refuses a password over 128 characters, even a correct one, and the invitation form has
  no maximum. Raise the limit or cap the form.
- Pass it only the cookie header: given all headers, it stores the member's IP address and browser.
- A suspended member keeps the "signed out" page they see today only if the check for a cookie stays
  a check for a cookie. `proxy.ts` needs its own answer when the database is down.
- The memory adapter must refuse production, as the seed fallback does now, and `proxy.ts` may not
  share its memory with the Server Actions.
- Clear the old `hope_shelter_session` cookie at sign-in and sign-out, or a rollback revives it.
- Eight unit suites passed only through the outage fallback that decision 1 removes. Done first: they
  now sign in through the harness and are admitted by the member check.
- Playwright signs in once and reuses the session: the limit is five sign-ins a minute per address.
- Pin the exact `better-auth` version. 1.7.0 to 1.7.2 had a required column that later 1.7 releases
  dropped, so a minor update can change the tables. Leave its `joins` option off (`schema.prisma` says
  why).
- Do not list `passwordHash` in `user.additionalFields`. The library would then load the hash and hand
  it to the function that sends the reset email.
- Keep one test that signs in through `auth.api` with the generated client on Postgres. The library
  checks the client, not the database, so nothing else notices a missing column.
- Declare `role` and `status` with `input: false`. Without it, the library's own `updateUser` lets a
  member change their role.
- Better Auth reads every `users` column that `schema.prisma` lists, at sign-in and on every session
  read. From this step on, a new `users` column must be in production before the code that adds it.
- Pass the secret as `secrets: [{ version: 1, value }]`. A `BETTER_AUTH_SECRETS` variable in the
  environment beats the `secret` option. A weak secret only logs a warning, so our own check must
  refuse it. Build the auth object on first use, or a missing secret can stop the whole site.
- Pass `transaction: true` to the Prisma adapter. The default is off.
- The `nextCookies` plugin swallows a failed cookie write, and sign-in still reports success. Our test
  mock of `next/headers` does not reach it. Calling with `returnHeaders: true` and setting the cookie
  ourselves should avoid both. That was not tried in a real Server Action.
- Suspending deletes the member's sessions in the same Prisma transaction as the status, and
  reactivating deletes them again. The library's `deleteUserSessions` ignores a surrounding transaction.
- When the database is down, sign-in throws something that is not an `APIError`. Say that sign-in is
  unavailable, not that the password is wrong.
- An invitation can now be accepted and the session still fail to start. Say "activated, please sign in".
- Nothing deletes an expired session unless its own cookie comes back, so `auth_sessions` only grows.
  Delete a member's expired rows when they sign in.
- `verifiedSessionOnly.test.ts` must also look for `getSession`, the new way to read an unchecked session.

**Step 4, password reset**

- Better Auth sends a reset to a pending or rejected address, leaves old sessions alive, and never
  writes `users.passwordHash`. Send only to `ACTIVE` members, and write the hash, the account row and
  the session deletion together in our own function.
- Set `verification: { storeIdentifier: "hashed" }`. The default keeps the reset token readable in
  `auth_verifications`.
- Send the email after the response. Otherwise a known address answers later than an unknown one (305 ms
  against 2 ms, with a mailer that takes 300), which shows who has an account.
- Delete the member's other reset links after a reset; they stay valid. Refuse a published password
  here too. Build the link ourselves, because the library's points at a route we do not mount.

**Step 5, the contract**

- Three moves, in this order: make the column nullable in production, deploy the code without it, then
  drop it. A build that no longer writes a `NOT NULL` column cannot insert a user (23502). Dropping it
  while the old build serves breaks sign-in and every session read.
- Today `passwordHash` being required is what stops the library from creating a user. Replace it with
  a `databaseHooks.user.create.before` that returns `false`. A new row defaults to STAFF and ACTIVE.
- From the second move on, `20261223_better_auth/rollback.sql` refuses to run as soon as `auth_accounts`
  holds a password that `users` does not.

## Rolling back

Through step 4, promote the previous build. Old code reads `users.passwordHash`, which is still
current because every write goes to both places. The new tables sit unused. People sign in again.
The old build writes only `users.passwordHash`, so run the backfill just before going forward and again
after. Empty `auth_sessions` before going forward: the old build ends none of those sessions, so somebody who signed
out there would be signed in again.
Step 5 is the one-way door, and needs its own go. It closes when the build that stops writing
`users.passwordHash` goes live, not when the column is dropped: from then on an older build finds no
password, or an old one, for anyone who has set one since.

## What would stop the work

- Step 3 cannot set the session cookie from a Server Action.
- Any protection above cannot be kept without mounting the public route.
- An existing authorization test can only pass by being weakened.

## Decisions, all answered yes by the owner (2026-12-23)

1. **Database outage.** Today, if Postgres is unreachable, a signed-in member keeps working on the
   cookie's claims. With database sessions nobody can be verified, so the admin area closes until
   it is back. *Recommended: accept; failing closed is the safer default.*
2. **Sponsors stay on the current system** for now. *Recommended: yes.*
3. **Delete the legacy admin token** (step 1). Anything still using that cookie stops working.
   *Recommended: yes.*
