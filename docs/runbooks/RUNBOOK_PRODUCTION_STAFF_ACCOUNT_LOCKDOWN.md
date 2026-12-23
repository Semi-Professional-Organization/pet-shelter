# Production Staff Account Lockdown Runbook

How to take the seeded staff accounts out of production and replace them with a real Super Admin,
without locking the owner out of `/admin` on the way.

**The governing fact:** every seeded account's password is published in this public repository and
its git history. Anyone can sign in as them — including `admin@hopeforstrays.org`, a Super Admin —
until the rows are suspended. The code fix (`loginAction` refusing published passwords in
production, `src/lib/security/publishedPasswords.ts`) closes the sign-in, but **no action in the app
changes an ACTIVE account's password**, so once that fix deploys, nobody can sign in as a seeded
account to do the steps below. Create the real Super Admin first.

---

## 1. Production state this runbook was written against (2026-09-17)

Confirmed by the owner, not observed from the repo:

| Setting | State | Consequence here |
|---|---|---|
| `DATABASE_URL` | Set; the Neon production branch (`ep-broad-band-…`); working | Suspending a row shuts that member out on their **next request**: every check re-reads the status |
| `RESEND_API_KEY` | **Not set** | Every email is simulated and delivered to nobody — see §2 |
| `STAFF_INVITE_SECRET` | Set, and read by nothing since #322 (2026-12-16) removed sign-up by invite code | None. It can be deleted from Vercel |
| `SESSION_SECRET` | Not rotated — **owner's decision of 2026-09-17** | **Leave it alone.** It no longer signs staff sessions, so rotating it ends none of them — see below |

**Ending sessions.** A staff session is a row in `auth_sessions`, and the cookie
(`hope_staff_session`) only names it. Delete the row and that browser is signed out on its next
request, with no redeploy. Suspending a member in the app deletes their rows. Suspending by SQL does
not, unless the SQL does it too, as B3 does: a suspended member is refused either way, but a row left
behind works again if SQL reactivates the account within 24 hours of that sign-in. Reactivating in the
app deletes the rows too.

To sign one person out (**suspend them first**, or they can sign in again):

```sql
DELETE FROM "public"."auth_sessions"
 WHERE "userId" IN (SELECT "id" FROM "public"."users" WHERE lower("email") = lower('THEIR@EMAIL.ORG'));
```

To sign everyone out, you included. They sign in again, and nothing else is lost:

```sql
DELETE FROM "public"."auth_sessions";
```

If you cannot get into the database, set a new `BETTER_AUTH_SECRET` in Vercel's Production environment
variables (at least 32 random characters) and redeploy. It signs the cookie, so every member has to
sign in again.

**Do not rotate `SESSION_SECRET` for this.** It ends no staff session. It would sign every sponsor
out, break the links in emails already sent, reset the shared rate limits and change the field
encryption key.

**During a database outage** nobody can sign in and every admin action is refused, until the database
is back. The seeded accounts exist in memory only outside production, with no `DATABASE_URL`.

**After an Instant Rollback** to a build from before staff sessions moved to `auth_sessions`
(December 2026), deleting rows does nothing, because that build does not read them. Suspending still
works there.

To see who is signed in now:

```sql
SELECT u."email", u."status"::text, s."createdAt" AS signed_in_utc, s."expiresAt" AS ends_utc
  FROM "public"."auth_sessions" s JOIN "public"."users" u ON u."id" = s."userId"
 WHERE s."expiresAt" > (now() AT TIME ZONE 'UTC')
 ORDER BY s."createdAt" DESC;
```

To see whether a seeded account was used before, two records of sign-ins exist, and **both are
best-effort**:

- The `AUTH_LOGIN_SUCCESS` audit row is written fire-and-forget. A failed insert is silent in
  production (`recordAuditLog`, `src/lib/domain/auditLog.ts`).
- `users."lastLoginAt"` is awaited, but `recordLogin` (`src/lib/server/memberStore.ts`) swallows its
  own failure.

```sql
SELECT "actorId", max("createdAt") AS last_recorded_sign_in_utc FROM "public"."audit_logs"
 WHERE "action" = 'AUTH_LOGIN_SUCCESS'
   AND "actorId" IN ('usr-admin-01', 'usr-coord-01', 'usr-animal-01', 'usr-editor-01', 'usr-staff-01', 'usr-vol-01')
 GROUP BY 1 ORDER BY 2 DESC;

SELECT "id", "lastLoginAt" FROM "public"."users"
 WHERE "id" IN ('usr-admin-01', 'usr-coord-01', 'usr-animal-01', 'usr-editor-01', 'usr-staff-01', 'usr-vol-01')
 ORDER BY "lastLoginAt" DESC NULLS LAST;
```

Treat the latest time across both as a lower bound, not proof. An empty result does not mean
nobody signed in.

## 2. Email is not configured

With no `RESEND_API_KEY`, `src/lib/email.ts` writes an `EMAIL_SENT` audit row with
`simulated: true` and sends nothing. The simulated send logs the template, recipient and subject —
**not the body, so no link can be recovered from logs**. In production that means:

- **Staff invitations cannot be delivered.** "Invite" in Staff & Permissions creates a pending
  account whose link nobody receives, and approving an access request (#322) sends the same
  invitation. Do not use either to create the Super Admin.
- Applicants get no confirmation, staff get no new-application alert, donors get no e-receipt email,
  and sponsors get no welcome or photo updates. The records themselves are still written.

Enabling email is `docs/runbooks/EMAIL_DELIVERABILITY_BEST_PRACTICES.md`. Until then, use §5.

## 3. Which seeded accounts to expect

Production was seeded once: one `DATABASE_SEEDED` audit row, 2026-08-15 10:58 UTC, sixteen minutes
after `e0884e9` committed the seed. That version of `prisma/seed.ts` wrote four accounts; the two
marked "later seed" exist only if it was run again. Check the roster in Staff & Permissions.

| Id | Email | Published password | Seeded by |
|---|---|---|---|
| `usr-admin-01` | `admin@hopeforstrays.org` | `admin123` | `e0884e9` (role ADMIN, shown as Super Admin) |
| `usr-coord-01` | `coordinator@hopeforstrays.org` | `coord123` | `e0884e9` |
| `usr-staff-01` | `staff@hopeforstrays.org` | `staff123` | `e0884e9` |
| `usr-vol-01` | `volunteer@hopeforstrays.org` | `vol123` | `e0884e9`, removed from the seed 2026-09-02 |
| `usr-animal-01` | `animals@hopeforstrays.org` | `animal123` | later seed only |
| `usr-editor-01` | `content@hopeforstrays.org` | `content123` | later seed only |

## 4. Procedure A — in the app (recommended; every step is audited)

Do this **before** the published-password fix deploys.

> **No longer applies; kept as the record of what it was.** #322 (2026-12-16) removed the invite
> code step 1 needs, and PR #46 is on `main`, so production refuses step 3's password. Use §5.

1. **Get the invite code.** Vercel → the project → Settings → Environment Variables →
   `STAFF_INVITE_SECRET` (Production). If Vercel shows it as a sensitive value that cannot be
   revealed, use Procedure B instead.
2. **Create your account.** `https://pet-shelter-phi.vercel.app/admin/login` → **Create Account**.
   Your name, your own email, a password of 12+ characters you use nowhere else, and the invite
   code. **Not one of the passwords in §3:** production accepts them until the code fix deploys,
   and refuses them at sign-in forever after, which would lock this account out. You are signed in
   as STAFF. Sign out.
3. **Promote it.** Sign in as `admin@hopeforstrays.org` (the seeded account — this is the last time).
   **Staff & Permissions** → your account → role **Super Admin**. Sign out.
4. **Suspend the seeded accounts.** Sign in as **your** account. **Staff & Permissions** → set every
   account from §3 that appears to **Suspended**. The app refuses to suspend yourself or the last
   active Super Admin, which is why step 3 comes first.
5. **Verify.**
   - Signing in as `admin@hopeforstrays.org` now answers "This staff account has been suspended"
     (or "Invalid staff email or password" once the code fix is deployed).
   - Your own sign-in still works.
   - The audit log shows one `MEMBER_SUSPENDED` row per account, with you as the actor.
6. **Merge the code fix** (PR #46), then confirm the deployed `/admin/login` shows no pre-filled
   email and no "Quick Demo" block.

## 5. Procedure B — SQL in the Neon console (when the invite code is unavailable)

Run in the Neon SQL editor against the production branch. Rehearsed 2026-09-17 on a throwaway local
PostgreSQL with production's `users` and `audit_logs` shape, then again after code review: sixteen
checks passed. B3 refuses to run while your account is missing, even when some other Super Admin
exists, and its suspension statement run on its own suspends nobody. B1's hash verifies with the
app's own `verifyPassword`, keeps leading and trailing spaces, and refuses published and short
passwords. Each suspension writes one audit row, and a re-run changes nothing. Rehearsed again
2026-12-23 on PostgreSQL 17.12 with the sign-in tables: the account from B2 signs in through the app's
own code, and B3, §6 and the SQL in §1 end the sessions they say they end and no others. None of this
has been run against production.

**B1. Hash your password on your own machine** (Git Bash, from anywhere with Node). The password is
read without echo and never leaves the machine; only the hash is printed. It refuses a password
shorter than 12 characters or one of the published ones (the list in
`src/lib/security/publishedPasswords.ts`): once the code fix deploys, a published password can never
sign in, so a Super Admin created with one is a lockout.

```bash
IFS= read -rs -p "New password: " PW && echo && PW="$PW" node -e 'const p=process.env.PW,c=require("crypto");if(p.length<12||["admin123","coord123","animal123","content123","staff123","vol123"].includes(p)){console.error("Refused: use 12+ characters, and not a password published in this repository.");process.exit(1)}const s=c.randomBytes(16).toString("hex");process.stdout.write(s+":"+c.scryptSync(p,s,64).toString("hex")+"\n")'; unset PW
```

**B2. Create your Super Admin.** Replace the three placeholders; paste the hash from B1. It is one
statement on purpose: it writes the member and the `auth_accounts` row sign-in reads the password
from, and a member without that row cannot sign in.

```sql
WITH owner AS (
  INSERT INTO "public"."users" ("id", "email", "name", "passwordHash", "role", "status", "updatedAt")
  VALUES ('usr-owner-' || substr(md5(random()::text), 1, 12), lower('YOU@EXAMPLE.ORG'), 'Your Name',
          'PASTE-THE-HASH-FROM-B1', 'SUPER_ADMIN', 'ACTIVE', now())
  RETURNING "id", "passwordHash"
)
INSERT INTO "public"."auth_accounts" ("id", "userId", "accountId", "providerId", "password", "updatedAt")
SELECT 'cred_' || "id", "id", "id", 'credential', "passwordHash", now() FROM owner;
```

Sign in with it at `/admin/login` before going on. If the SQL fails, neither row was saved. If it
fails on `role`, stop: the production `Role` type is not what this runbook assumes. If it fails on
`users_email_key`, that address already has an account: use another address.

**B3. Suspend the seeded accounts and end their sessions.** Replace every `YOU@EXAMPLE.ORG` with the
email from B2. It refuses to run unless that account is an active Super Admin, and the suspension
itself repeats the check, so it cannot suspend anything without your account even if an editor runs
the statements one at a time. Writes one `MEMBER_SUSPENDED` audit row per account it suspends. Safe to
re-run.

```sql
BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "public"."users"
     WHERE lower("email") = lower('YOU@EXAMPLE.ORG') AND "status" = 'ACTIVE' AND "role" = 'SUPER_ADMIN'
  ) THEN
    RAISE EXCEPTION 'YOU@EXAMPLE.ORG is not an active Super Admin. Create it and sign in with it first.';
  END IF;
END $$;

WITH suspended AS (
  UPDATE "public"."users" SET "status" = 'SUSPENDED', "updatedAt" = now()
   WHERE "id" IN ('usr-admin-01', 'usr-coord-01', 'usr-animal-01', 'usr-editor-01', 'usr-staff-01', 'usr-vol-01')
     AND "status" <> 'SUSPENDED'
     AND EXISTS (
       SELECT 1 FROM "public"."users" AS owner
        WHERE lower(owner."email") = lower('YOU@EXAMPLE.ORG') AND owner."status" = 'ACTIVE' AND owner."role" = 'SUPER_ADMIN'
     )
  RETURNING "id", "email", "role"::text AS "role"
), signed_out AS (
  DELETE FROM "public"."auth_sessions"
   WHERE "userId" IN ('usr-admin-01', 'usr-coord-01', 'usr-animal-01', 'usr-editor-01', 'usr-staff-01', 'usr-vol-01')
     AND EXISTS (
       SELECT 1 FROM "public"."users" AS owner
        WHERE lower(owner."email") = lower('YOU@EXAMPLE.ORG') AND owner."status" = 'ACTIVE' AND owner."role" = 'SUPER_ADMIN'
     )
)
INSERT INTO "public"."audit_logs" ("id", "action", "actorId", "actorEmail", "actorRole", "targetEntity", "targetId", "details", "metadata")
SELECT 'aud-lockdown-' || "id" || '-' || to_char(now(), 'YYYYMMDDHH24MISS'),
       'MEMBER_SUSPENDED', NULL, 'operator@direct-sql', 'SYSTEM', 'User', "id",
       'Suspended by direct SQL: a seeded account whose password is published in the public repository.',
       jsonb_build_object('memberEmail', "email", 'memberRole', "role", 'runbook', 'RUNBOOK_PRODUCTION_STAFF_ACCOUNT_LOCKDOWN.md')
  FROM suspended;

COMMIT;

SELECT "id", "email", "role"::text, "status"::text,
       (SELECT count(*) FROM "public"."auth_sessions" WHERE "userId" = "users"."id") AS sessions
  FROM "public"."users"
 WHERE "id" IN ('usr-admin-01', 'usr-coord-01', 'usr-animal-01', 'usr-editor-01', 'usr-staff-01', 'usr-vol-01')
 ORDER BY "id";
```

Expect `SUSPENDED` and 0 sessions on every row.

**B4. Verify.**

- Signing in as `admin@hopeforstrays.org` answers "This staff account has been suspended" (or
  "Invalid staff email or password" once the code fix is deployed). Your own sign-in still works.
- The audit log shows one `MEMBER_SUSPENDED` row per suspended account, with actor
  `operator@direct-sql` rather than your account, because the change did not go through the app.

Then merge the code fix, as in §4 step 6.

## 6. Undo

Reactivating a seeded account re-opens the hole for as long as the code fix is not deployed, and
achieves nothing once it is (its password is refused). If it is ever needed for a single account, this
also ends any session left from before the suspension, which would otherwise work again:

```sql
WITH reactivated AS (
  UPDATE "public"."users" SET "status" = 'ACTIVE', "updatedAt" = now() WHERE "id" = 'usr-…'
  RETURNING "id"
)
DELETE FROM "public"."auth_sessions" WHERE "userId" IN (SELECT "id" FROM reactivated);
```

It reports the sessions it deleted, so 0 is a normal result.

## 7. Related production work

- **Status enum migration.** Adoption applications and status changes are being lost in production
  because the `ApplicationStatus`/`PetStatus` types are missing. The rehearsed fix is
  `prisma/migrations/manual/20260917_status_enums/migration.sql`, on master since PR #47; its
  header is the procedure. It changes only the database and has to be applied by hand in the Neon
  SQL editor, and every day it waits loses whatever applications arrive.
- **The 2026-09-14 test rows.** Local e2e wrote three RM30 donations holding receipts
  `HFS-DON-202609-0001` to `0003`. Receipts are append-only statutory records
  (`prisma/schema.prisma`, model `Donation`): correct them with an offsetting record, never by
  deleting or renumbering. That decision is the owner's; see
  `docs/runbooks/RUNBOOK_DONATIONS_AND_SPONSORSHIP_PAYMENTS.md`.
