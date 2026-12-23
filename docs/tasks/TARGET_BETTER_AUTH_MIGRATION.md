# Target: staff authentication on self-hosted Better Auth

**Status:** approved by the owner on 2026-12-23, with all three decisions answered yes. Steps 1 and 2 are
merged, and production has the tables. Step 3 is built and waits for the owner, who has steps to take
before and after it merges. Steps 4 and 5 are not started. Written against `84210c5e`. Claim and kill
conditions: `tasks/open/CLAIM-better-auth-migration.md`.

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
| A Server Action's sign-in sets the cookie, and `proxy.ts` can answer 403 from the session | MEASURED on Next 16.4.6 and 16.5.3 (K5 to K7, T1 and T2 in the claim) |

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
| A deleted member has no session, even a seeded id | `dal.ts` |
| Stored role is never widened (VOLUNTEER is not STAFF) | `session.ts`, `dal.ts` |
| No answer from the database is never "allowed", "signed out" or "wrong password" | `dal.ts`, `adminSession.ts`, `loginAction`, the admin layout |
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
5. **Contract**, after step 4 has run in production for a while: drop `users.passwordHash`, and stop
   clearing the retired `hope_shelter_session` cookie. The order differs from step 2; see below. MFA
   (`twoFactor` plugin) can follow at any point after step 3.

## What steps 2 to 5 must also do

Found on 2026-12-23 by the step 3 spike and by reading the code. Each was run on a throwaway database
or read in the source. Steps 2 and 3 are built.

**Step 2, the schema**

- Done in `prisma/migrations/manual/20261223_better_auth/`; each file's header says when to run it.
- The Preview database needs `migration.sql` as well. Until step 2 merges, every other checkout reports
  the new tables as drift, and a forced `prisma db push` from one of those would try to drop them.

**Step 3, the switch**

Built as designed above. The choices it had to make are in
`tasks/decisions/2026-12-23-staff-sessions-are-better-auths-behind-our-own-functions.md` and
`tasks/decisions/2026-12-23-a-database-outage-closes-the-admin-area.md`. It differs from this plan once:
the sealed-cookie code is deleted here, not in step 5, because nothing calls it any more.

**The owner's steps, in this order:**

1. Set `BETTER_AUTH_SECRET` in Vercel, for production and for preview: two different random values of
   at least 32 characters. Without it the site serves and no member can sign in.
2. On the branch Vercel previews use, make sure `migration.sql` has run, then run `backfill.sql` and
   `verify-backfill.sql`.
3. Redeploy the pull request's preview, because a build keeps the variables it was built with. Sign in
   there with a real account: the published passwords are refused. Open `/admin/members`, the one page
   `proxy.ts` guards as well: a Super Admin sees it, and any other role gets a 403.
4. Just before merging, run `backfill.sql` and `verify-backfill.sql` on production.
5. Merge.
6. Once the new build is live and the old one has stopped serving, run both on production again. With
   Vercel's Skew Protection on, the old one keeps answering open pages until that window ends.

What later steps and anybody changing sign-in must keep:

- Pin the exact `better-auth` version. 1.7.0 to 1.7.2 had a required column that later 1.7 releases
  dropped, so a minor update can change the tables. Leave its `joins` option off (`schema.prisma` says
  why).
- Better Auth reads every `users` column that `schema.prisma` lists, at sign-in and on every session
  read. A new `users` column must be in production before the code that adds it.
- Do not list `passwordHash` in `user.additionalFields`. The library would then load the hash and hand
  it to the function that sends the reset email.
- The library's `deleteUserSessions` ignores a surrounding transaction. Delete the rows through Prisma,
  as suspending a member does.

Its known limits:

- Signing out while the database is down clears the browser's cookie and leaves the session's row, so a
  copy of that cookie works again until its 24 hours end.
- When the database cannot be reached and does not refuse either, each check waits out the connection
  timeout, 10 seconds. `/admin/members` checks twice, in the proxy and in the page. A query on a
  connection already open has no time limit of ours, as before this.
- Trying again during an outage uses up the sign-in limits, which are spent before anything is looked up.
- A member's expired sessions are deleted when they next sign in. Somebody who never returns leaves
  theirs behind.
- The library refuses an address our invitation form would refuse, which matters only for a member added by
  hand in SQL. The two checks agreed on all 468 addresses tried.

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
