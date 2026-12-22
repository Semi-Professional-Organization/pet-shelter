# Target: staff authentication on self-hosted Better Auth

**Status:** approved by the owner on 2026-12-23, with all three decisions answered yes. Step 1 is
done; steps 2 to 5 are not started. Written against `84210c5e`. Claim and kill conditions:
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
of the `users` table changed only as in the appendix (two roles and two statuses, not all).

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
2. **Expand the schema.** `prisma/migrations/manual/…_better_auth/` with `migration.sql`,
   `backfill.sql`, `rollback.sql` and a rehearsal, plus the Prisma models. No behaviour changes. The
   owner applies it to production **before** merging, because `main` deploys on merge.
3. **Switch sign-in.** The design above. Until step 5, every password write (invitation accepted)
   writes **both** `users.passwordHash` and the account row, and so does the seed. Run the backfill
   again just before merging and once more when the new build is live, for a password set on the old
   build in between. The Playwright fixture, which signs its own cookie today, signs in for real.
   Everyone signs in once more after the deploy.
4. **Password reset and "sign out everywhere"**, sent through Resend, with the reset also writing
   `users.passwordHash`. This also closes the invited-then-suspended dead end in
   `tasks/open/staff-account-flows-with-no-way-forward.md`, if the owner wants it to.
5. **Contract**, after step 4 has run in production for a while: drop `users.passwordHash` and the
   old session code. MFA (`twoFactor` plugin) can follow at any point after step 3.

## What steps 2 to 4 must also do

Found on 2026-12-23 by the step 3 spike and by reading the code. Each was run on a throwaway database
or read in the source; none is built.

**Step 2, the schema**

- Do not paste the appendix. Its unnamed unique index gets a name Prisma does not expect, so
  `db:check-drift` fails and `db:push` is blocked. Name every index and constraint as Prisma does
  (`auth_accounts_providerId_accountId_key`), make the file safe to run twice, and give it the
  header, checks and rollback of `20261216_staff_access_requests`.
- Ship the backfill as its own file, for `ACTIVE` and `SUSPENDED` members only, with
  `ON CONFLICT DO NOTHING`. The appendix's `DO UPDATE` overwrote a newer password.
- The Preview database needs the file as well. Until step 2 merges, every other checkout reports the
  new tables as drift, and `db:push` from one of those would drop them.

**Step 3, the switch**

- **Owner, before it merges:** set `BETTER_AUTH_SECRET` in Vercel, for production and preview.
  Without it the site serves and no member can sign in.
- Better Auth returns the raw session token with the session. Copy out only id, email, name, role and
  expiry, because the browser keeps what sign-in returns in `localStorage`.
- Set `expiresIn` to 24 hours, `disableSessionRefresh`, and the cookie's name and `secure` flag.
  Left alone, they are 7 days, sliding, and decided by the base URL.
- Better Auth signs in a suspended member, so our own status check stays, at sign-in and on every
  read. It also tells no difference between "wrong password" and "blocked" except by error code.
- `acceptInvitation` starts a session too. It must create the account row in the same write as the
  password, only while the member is still `INVITED`.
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
- Seven unit suites pass only through the outage fallback that decision 1 removes
  (`tasks/open/seven-unit-suites-are-authorized-by-the-dal-fallback.md`). Fix them first.
- Playwright signs in once and reuses the session: the limit is five sign-ins a minute per address.

**Step 4, password reset**

- Better Auth sends a reset to a pending or rejected address, leaves old sessions alive, and never
  writes `users.passwordHash`. Send only to `ACTIVE` members, and write the hash, the account row and
  the session deletion together in our own function.

## Rolling back

Through step 4, promote the previous build. Old code reads `users.passwordHash`, which is still
current because every write goes to both places. The new tables sit unused. People sign in again.
The old build writes only `users.passwordHash`, so run the backfill again after going forward.
Step 5 is the one-way door: it drops the column, and needs its own go.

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

## Appendix: the migration the first spike ran

**Not to be applied.** Step 2 replaces it, for the reasons under "What steps 2 to 4 must also do".

```sql
ALTER TABLE users
  ADD COLUMN "emailVerified" boolean NOT NULL DEFAULT false,
  ADD COLUMN image text;

CREATE TABLE auth_sessions (
  id text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  token text NOT NULL UNIQUE,
  "expiresAt" timestamp(3) NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  "updatedAt" timestamp(3) NOT NULL
);
CREATE INDEX ON auth_sessions ("userId");

CREATE TABLE auth_accounts (
  id text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamp(3),
  "refreshTokenExpiresAt" timestamp(3),
  scope text,
  password text,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  "updatedAt" timestamp(3) NOT NULL
);
CREATE UNIQUE INDEX ON auth_accounts ("providerId", "accountId");
CREATE INDEX ON auth_accounts ("userId");

CREATE TABLE auth_verifications (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  "expiresAt" timestamp(3) NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  "updatedAt" timestamp(3) NOT NULL
);
CREATE INDEX ON auth_verifications (identifier);

-- Re-runnable: the second run, just before the switch, picks up passwords set in between.
INSERT INTO auth_accounts (id, "userId", "accountId", "providerId", password, "updatedAt")
SELECT 'cred_' || id, id, id, 'credential', "passwordHash", now() FROM users
ON CONFLICT ("providerId", "accountId")
DO UPDATE SET password = EXCLUDED.password, "updatedAt" = now();
```

The first spike ran the insert with `ON CONFLICT DO NOTHING`. The `DO UPDATE` form above was run
later and is wrong: it overwrites a password newer than `users.passwordHash`.
