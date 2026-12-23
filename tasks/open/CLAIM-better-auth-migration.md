# Better Auth migration (staff), claim and kill conditions

**Status:** building, step 3 of 5 (steps 1 and 2 merged as #377 and #390) · opened 2026-12-23 · planned by session
f8e3529a-1a55-43aa-8ec8-22696c3ff8e8, built by the sessions named under "Building it"

Problem: staff authentication is hand-rolled and lacks password reset, revocable sessions and a
path to MFA.
Claim: self-hosted Better Auth over the existing `users` table, because it can keep existing
password hashes, roles and the approval flow.
frame-confidence: high — the owner chose it on 2026-12-23 ("go with self-hosted better auth").

## Kill conditions (registered before the spike; do not edit)

- K1: Better Auth cannot sign a user in against a password hash made by the current
  `hashPassword` through a custom `password.verify`.
- K2: Its Prisma adapter, on Prisma 7, cannot use the existing `users` table (Postgres enum
  `role` and `status`, cuid ids) after only additive changes to that table.
- K3: A suspended member cannot be refused a new session, or cannot lose a live one on the next
  request.
- K4: With no database, seeded demo staff cannot sign in (the offline mode the test suites and
  local development rely on).

## Spike verdict (2026-12-23, Context-isolated: no)

SURVIVED, K1 to K4: none fired. `better-auth@1.7.31`, Prisma 7.10.1, embedded Postgres and the
memory adapter; each printed sign-in 200, wrong password 401, suspended sign-in 401 with no
cookie, and a null session after deleting the user's sessions. The throwaway used two of the roles
and two of the statuses. Plan: `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`.

# Building it, from 2026-12-23

session: 4ea044fe-ad5a-4beb-b77d-eae81e1e0fd7 · phase: review, step 3 · paths: `src/lib/server/`,
`src/lib/security/`, `src/actions/auth.ts`, `src/actions/members.ts`, `src/proxy.ts`, `prisma/seed.ts`,
`tests/setup/`, `e2e/`

Step 1 was built by session 2eccf618-2eb1-47ee-8d91-e58cdaaa3a63 (PR #377), step 2 by session
b5fc3b75-dfbd-48e8-9013-5898f006919c (PR #390).

The owner approved the plan and its three decisions on 2026-12-23 ("yes to all three, continue in a
fresh thread"). Not covered: merging a pull request, or writing to the production database.

## Kill conditions, step 1 (registered before the checks ran; do not edit)

- S1: something in `src/`, `scripts/`, `e2e/` or CI issues or sends the `admin_session` cookie, so
  removing its reader breaks a live path.
- S2: something besides the `admin_session` branch reads `ADMIN_SECRET_KEY`, so dropping it stops a
  boot, a build or a script.
- S3: an existing test of the signed-session branch passes only by being weakened.

## Kill conditions, step 3 (registered before the spike ran; do not edit)

Tested before step 2 asks the owner for a production migration, because the migration is only worth
applying if step 3 can be built.

- K5: a Next.js Server Action that calls `auth.api.signInEmail` with the `nextCookies()` plugin does
  not return the Better Auth session cookie to the browser, or the next request does not read a
  session from it.
- K6: `proxy.ts` on this repo's Next.js version cannot read that session (from the database, by
  `auth.api.getSession`) and so cannot answer 403 for a member without the permission.
- K7: signing out, or deleting the user's session rows, leaves a request with the old cookie signed in.

## Build Gate — step 1, remove the legacy `admin_session` secret  ·  lane: GRAVE  ·  branch: refactor/remove-legacy-admin-session

### Phase 0 — frame
- [x] `Problem:` a static cookie equal to `ADMIN_SECRET_KEY` signs anyone in as ADMIN for pet writes
      and uploads, with no expiry, no person and no way to revoke it; a new sign-in system would not
      see it.
- [x] `Claim:` delete the branch and retire the secret, because the signed session already covers
      every path the application itself uses.
- [x] `frame-confidence:` high — plan step 1 and decision 3, approved by the owner on 2026-12-23.

### Phase 1 — stack + fences
- [x] Stack, ordered by which I would rather not be wrong about:
      A1 [ASSERTED] nobody outside this repository depends on the cookie — invalidates nothing in the
      code: the owner accepted that "anything still using that cookie stops working".
      A2 [MEASURED] nothing in the repository issues or sends it (S1, below).
      A3 [MEASURED] nothing else reads `ADMIN_SECRET_KEY` (S2, below), so no boot, build or script
      needs it.
      A4 [ASSERTED] a production build and boot without the variable serve and log nothing — cheap
      check: `next build` then `next start` with `SESSION_SECRET` alone, at verification.
- [x] Memory searched: `docs/archives/tasks/TARGET_LEGACY_ADMIN_TOKEN_REMOVAL.md` (§2 reached A2 on
      2026-08-28; re-checked, not inherited), `decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md`,
      `decisions/2026-12-16-staff-sign-up-is-a-request-not-an-invite-code.md` (how the last secret
      was retired), `open/admin-console-loose-ends-from-the-role-sweep.md` §5.
- [x] Fence sweep. `LEGACY_ADMIN_TOKEN_PRINCIPAL` kept a token's audit rows apart from a person's:
      with no token there is nothing to keep apart. The published default of `ADMIN_SECRET_KEY` is
      still in git, so it stays refused for `SESSION_SECRET`. The 2026-10-27 rule (a feature's secret
      is logged, only the session secret stops the boot) loses its last example but not its reason:
      step 3 adds `BETTER_AUTH_SECRET` under it, so the rule and its tests stay.

### Phase 2 — falsification
- [x] RAW EVIDENCE for A1's checkable half, that this repository gives nobody the cookie.
      Command: `git grep -nE '"admin_session"|admin_session=' -- src scripts e2e .github next.config.* prisma`
      Output:
      ```
      src/lib/security/adminSession.ts:129:    const token = cookieStore.get("admin_session")?.value;
      ```
      Every cookie writer in `src`, `scripts`, `e2e` and `prisma` sets `hope_shelter_session`, the
      sponsor cookie, the language or the retired `hope_admin_token`.
      **Would have shown instead, if false:** a `.set(`, a `Cookie:` header or a second reader. The
      one instruction to send it is a runbook's curl example
      (`RUNBOOK_PRODUCTION_MEDIA_STORAGE.md`), rewritten in this change.
- [x] Every other invalidating assumption: S2's only readers are `getAdminSecretKey` and the branch
      being deleted; CI passes the variable to `next build`, which does not read it.
- [x] Kill conditions S1 to S3 registered before the checks. S1 and S2 did not fire. S3 is judged on
      the finished diff.
- [x] **Failure Truth** — an operator's script that used the cookie gets a 403 from `/api/upload`.
- [x] **Reversibility** — revert the commit; the variable is still in the hosting dashboard until the
      owner deletes it.

### Hygiene
- [ ] No ride-alongs — the plan and this claim travel with step 1 as the owner asked; checked again
      on the finished diff.
- [x] Ledger — a decision entry records what happens to the secret; §5 of the loose-ends entry closes.

**Not verified:** A1 (nobody outside the repository uses the cookie) cannot be checked from here:
production's audit log would show an actor `legacy-admin-token`, and agents do not read production.
A4 is checked at verification, not before.

### Verdict, step 1 (2026-12-23, on the finished diff)

S1 and S2 did not fire (greps above). S3 did not fire: the signed-session cases kept their
assertions, less the `authMethod` field that no longer exists. A4 is now MEASURED: `next build` and
`next start` with `SESSION_SECRET` alone serve the public page (200) and log nothing under
`[security/secrets]`. With `ADMIN_SECRET_KEY` still set and a cookie equal to it, `POST /api/upload`
answers 403. The four cases that present the cookie failed against the old code, which archived the
pet and stored the file.

### Left open by step 1

- [ ] **Owner:** confirm that Vercel's Deployment Protection covers the older production deployments,
      or delete them. Each still accepts the retired cookie at its own address.
- [ ] **Owner:** delete `ADMIN_SECRET_KEY` from the Vercel environments. Not urgent.

## Spike verdict, step 3 assumptions (2026-12-23, Context-isolated: yes)

SURVIVED, K5 to K7. Next 16.4.6 built and started in production mode, `better-auth@1.7.31`, Prisma
7.10.1, embedded Postgres, driven over HTTP and in a real Chromium. The main branch has since moved to
Next 16.5.3, which the spike did not run.

- K5: the Server Action's response carried the session cookie (HttpOnly, SameSite=lax, 24 hours), and
  the next request read the member from it. With no cookie, or one character changed, it read nobody.
- K6: `proxy.ts` read the session from Postgres and answered a real 403 for a STAFF member, 200 after
  a promotion in the database with the same cookie, and 403 again after the demotion.
- K7: after sign-out, or after the rows were deleted, the old cookie read nobody. One limit: signing
  out while the database is down clears the browser's cookie but leaves the row, so a copy of that
  cookie works again until it expires.

What the spike and the code maps add to the plan is in its section "What steps 2 to 5 must also do".

# Step 2, expand the schema

The owner approved starting it on 2026-12-23 ("Sure please do so thoroughly"). Not covered: merging a
pull request, or running anything against the production or Preview databases.

## Kill conditions, step 2 (registered before any check ran; do not edit)

- E1: on a real PostgreSQL, `migration.sql` applied to the schema before step 2 leaves
  `prisma migrate diff` (what `db:check-drift` reads) any statement to run, or leaves a column, type,
  default, index name or constraint name that differs from Prisma's own DDL for the new schema.
- E2: it changes an existing `users` value, or an existing object other than by adding the two columns;
  or a second run raises, or changes anything.
- E3: the code from before step 2 cannot do something on the migrated database that it can do on the
  old one, so applying the file before the merge would itself break production.
- E4: deployed before the migration is applied, the step 2 build breaks sign-in, an existing session,
  or anything else beyond inviting a member and filing an access request.
- E5: `better-auth@1.7.31` with email and password, database sessions and password reset needs a
  column, type or uniqueness these models lack, so step 3 would need a second production migration.
- E6: the backfill, run before the switch and again after it, leaves an `ACTIVE` or `SUSPENDED` member
  without an account row, replaces a newer account password, or gives an `INVITED`, `PENDING` or
  `REJECTED` person a row.
- E7: `rollback.sql` does not bring back the old schema exactly, names included.
- E8: an existing test passes only by being weakened.

## Build Gate — step 2, expand the schema  ·  lane: GRAVE  ·  branch: feat/better-auth-schema

Written after five testers attacked a draft of the SQL on throwaway databases and before any file of
this step existed in the repository.

### Phase 0 — frame
- [x] `Problem:` Better Auth keeps sessions, password hashes and reset tokens in tables this database
      does not have, and `main` deploys on merge, so step 3 cannot ship before they exist.
- [x] `Claim:` add three tables and two `users` columns by hand-written SQL that matches Prisma's own
      DDL, because adding only is what keeps a code rollback safe.
- [x] `frame-confidence:` high — plan step 2, approved by the owner on 2026-12-23.

### Phase 1 — stack + fences
- [x] Stack, ordered by which I would rather not be wrong about:
      A1 [UNKNOWN] how the Neon SQL editor sends a pasted file: as one transaction, or statement by
      statement — invalidates the design if the file is only safe one way.
      A2 [ASSERTED] production's `users` table is the one in `main`'s schema — cheap check: the owner's
      `db:check-drift`, before applying.
      A3 [MEASURED] `better-auth@1.7.31` needs nothing these models lack (E5, below).
      A4 [MEASURED] today's code works on the migrated database (E3, below).
      A5 [MEASURED] deployed first, the new build breaks only the two known actions (E4, below).
- [x] Memory searched: `20261216_staff_access_requests` and `20261105_drop_receipt_tax_columns`,
      `lessons/2026-09-03-a-backfill-is-a-deploy-ordered-step-not-a-migration-detail.md`,
      `lessons/2026-09-11-a-rehearsal-that-resolves-its-target-from-config-rehearses-nothing.md`,
      `lessons/2026-12-23-sql-that-worked-in-a-spike-is-not-yet-a-migration.md`.
- [x] Fence sweep: n/a, nothing removed. Two conventions are departed from on purpose: no
      `BEGIN`/`COMMIT` around the file (A1), and the rollback order is the reverse of #322's.

### Phase 2 — falsification
- [x] RAW EVIDENCE for A1. It cannot be observed from here, so the design must not depend on it. One
      `DO` block, with the lock timeout and the advisory lock inside it, sent four ways to PostgreSQL
      17.12: whole; one session; a new session per statement; inside an outer transaction.
      Output:
      ```
      top-level statements: 1
      [whole] apply/again/rollback/again errors [0,0,0,0], differences after apply 0, after rollback 0
      [stmtSession] apply/again/rollback/again errors [0,0,0,0], differences after apply 0, after rollback 0
      [stmtStateless] apply/again/rollback/again errors [0,0,0,0], differences after apply 0, after rollback 0
      [wrapped] apply/again/rollback/again errors [0,0,0,0], differences after apply 0, after rollback 0
      another session keeps the advisory lock for 8 s: 5167 ms ["55P03 canceling statement due to lock timeout"]
      whole file, lock timeout, then pasted again in the same session: 1st ["55P03 ..."], 2nd [], session usable
      migration and rollback at once, a new session per statement, 15 pairs: {"old schema":11,"new schema":4}
      ```
      **Would have shown instead, if false:** what the usual `BEGIN … COMMIT` form printed in the same
      run: `still waiting, no error`, `25P02 current transaction is aborted` on the retry, and 8 of 15
      pairs left `MIXED`, the tables without the columns.
- [x] Every other invalidating assumption: A3, the library's own migration planner has nothing left to
      run after the draft, and 40 members (every role and status) signed in or were refused as they
      should be. A4, `npm run test:db` with the old client on the migrated database: 75 passed. A5, the
      real modules ran against an unmigrated database: only inviting a new address and filing a new
      access request failed (P2022).
- [x] Kill conditions E1 to E8 registered in `23472679`, before any check. None fired on the draft.
      Judged again on the finished files, below.
- [x] **Failure Truth** — merged before it is applied: invitations fail, and the public request form
      answers differently for an address that already has a row.
- [x] **Reversibility** — roll the code back and leave the tables; `rollback.sql` drops them.

### Hygiene
- [x] No ride-alongs — two ledger entries came out of the falsification itself: one new
      (whether production still had #276's receipt tax columns; settled and deleted, see below), one corrected
      (`staff-account-flows-with-no-way-forward.md` §3). Nothing under `src/` changed.
- [x] Ledger — `decisions/2026-12-23-the-better-auth-tables-ship-empty.md`, a lesson, the entries above.

**Not verified:** A1 and A2. Agents do not read production.

### Verdict, step 2 (2026-12-23, on the finished files)

None of E1 to E8 fired. All on throwaway databases. "The rehearsal" is `rehearse.mjs`, 40 of 40.

- E1: on PostgreSQL 17.12, `npm run db:check-drift` listed 11 additive statements before the file and
  "No drift" after it had run twice. The rehearsal compares 62 facts with Prisma's own DDL, names
  included; 14.25, 15.20, 16.16 and 18.7 gave the same result.
- E2: every value in 40 users rows, and every existing column, index and constraint on every table, was
  unchanged; a second run changed nothing.
- E3: `main`'s code and client passed all 75 database tests, and its seed ran, on the migrated database.
- E4: this branch's client on the unmigrated database failed the 11 access-request tests, each on the
  insert (P2022), and passed the other 64. Applied, it passed all 75. The real modules showed the same:
  sign-in, sessions and every update work; only the two inserts fail. `npm run db:seed:local` also
  needs the columns, which matters only for a local database.
- E5: `better-auth@1.7.31` found nothing left to create after the file. Sign-in, sessions, reset and
  password change all worked. So did 1.8.0-beta.13, whose core tables are the same.
- E6: in the rehearsal, and on 14 to 18. A person suspended before ever accepting gets a row holding
  their placeholder, which opens nothing.
- E7: the rollback matched the old schema exactly, twice, and the file applied again after it. It refuses
  to run while `auth_accounts` holds a password that `users` does not. With two connections on 17.12, a
  password saved while it was running was lost at first; it now locks before it looks, and refuses.
- E8: no test changed. 3399 passed and 7 skipped, as before this step.

Again after merging #382, #383 and #385, on a database whose new tables came from `migration.sql`:
"No drift", `verify.sql` OK, the seed ran, 76 database tests passed; 3425 other tests passed. The same
after merging #391, #393, #395 and #400, with 78 database tests and 3540 others.

### Left open by step 2

- [x] The merge: #390 is `06ba5b0a` on `main`, 2026-12-23.
- [x] Drift check against production, run on 2026-12-23 at the owner's request: "No drift" from `main`
      at `b3e50263`. So production has what `migration.sql` starts from, and #276's receipt tax columns
      are gone; that entry is deleted.
- [x] `migration.sql` on production, applied by the owner on 2026-12-23. Read back afterwards in a
      read-only transaction: `verify.sql` says `OK`, 45 match, 0 differ, the three tables are empty,
      and `db:check-drift` from this branch says "No drift".
- [ ] Whether the Preview database has it too was not checked. Step 3's preview needs it, and
      `backfill.sql` after it.

# Step 3, switch sign-in

The owner approved starting it on 2026-12-23: "yes to both, start step 3 once #390 is merged", then
"merge it once checks pass, then start step 3". The same answer settled the screen for a database
outage: signed-in staff keep the console, every action is refused, and the login form says sign-in is
unavailable. Not covered: merging the pull request, running the backfill, or changing Vercel.

## Kill conditions, step 3 build (registered before any check ran; do not edit)

K5 to K7 above were judged on Next 16.4.6. These are for the build itself, on Next 16.5.3.

- T1: neither `nextCookies()` nor `returnHeaders: true` with our own `cookies().set` puts the session
  cookie on a real Server Action's response, or the next request does not read the member from it.
- T2: with no database, under `next dev`, a session made by a Server Action is not seen by a page or by
  `proxy.ts`, so offline development cannot open `/admin/members`.
- T3: a production build without `BETTER_AUTH_SECRET`, or without `DATABASE_URL`, does not build, boot
  or serve a public page; or it signs somebody in.
- T4: a row of the plan's "Existing protections that must survive" cannot be kept, or has no test that
  fails when the protection is taken out.
- T5: an existing authorization test passes only by being weakened.
- T6: with the database unreachable, a request with a session cookie is let through anywhere, or signs
  the member out of the console, or a correct password is answered as a wrong one.
- T7: the session token reaches page scripts: in an action's result, a page's payload or `localStorage`.
- T8: after the backfill a member cannot sign in with the password they have; or, after a rollback, the
  previous build refuses a password set on the new one.
- T9: a suspended member's session works, or works again after they are reactivated.

## Build Gate — step 3, switch sign-in  ·  lane: GRAVE  ·  branch: feat/better-auth-sign-in
## retroactive: built before this gate — the switch under `src/`. The kill conditions and the trial that settled T1 and T2 came first; writing the gate out did not.

### Phase 0 — frame
- [x] `Problem:` a staff session is a sealed cookie that nobody can revoke.
- [x] `Claim:` Better Auth keeps the sessions behind the functions callers already use, because that
      leaves every caller and every rule about what a member may do untouched.
- [x] `frame-confidence:` high — the owner approved the plan and this step on 2026-12-23.

### Phase 1 — stack + fences
- [x] Stack:
  - A1 [MEASURED] A real Server Action can set the session cookie on Next 16.5.3 — below.
  - A2 [MEASURED] With no database, the proxy and the app see one memory store — below.
  - A3 [MEASURED] An outage never reads as "nobody", "not allowed" or "wrong password" — T6.
  - A4 [ASSERTED] Vercel's Production and Preview will hold `BETTER_AUTH_SECRET` before the merge. Only
    the owner can see that; without it the site serves and nobody can sign in (T3).
  - A5 [ASSERTED] Production's members all have an address the library accepts. The invitation form and
    the library agreed on all 468 addresses tried; a row added by hand in SQL is the exception.
- [x] Memory searched first: the 2026-09-08 decision on deleted members, #286 on exact tokens, the
      2026-10-27 decision on which secret may stop the boot, and the sign-in timing entry.
- [x] Fences. Outage fallback in the DAL: removed by the owner's decision 1. Unseeded-database login:
      `tasks/decisions/2026-12-23-a-database-outage-closes-the-admin-area.md`. Exact cookie (#286): kept,
      in `isExactAsIssued`. Retired cookie: cleared, so a rollback does not revive it. Sign-in naming its
      own columns: given up, recorded in the other decision of the same date.

### Phase 2 — falsification
- [x] RAW EVIDENCE for A1 and A2, from a throwaway Next 16.5.3 production build and `next dev`:
      ```
      ### browser: JavaScript on, Secure cookie, http://localhost
         after sign-in: http://localhost:3060/me <<USER super@x.test SUPER_ADMIN ACTIVE>>
         browser jar: [{"name":"hope_staff_session","secure":true,"httpOnly":true,"sameSite":"Lax","hours":24}]
         reload /me: <<USER super@x.test SUPER_ADMIN ACTIVE>>
      ### no database, next dev: /admin/members through proxy
         -> body: <<MEMBERS PAGE RENDERED>>
         server| [proxy getSession] super@x.test SUPER_ADMIN runtime: nodejs v26.4.0
      ```
      **Would have shown instead, if false:** an empty jar and `<<NULL>>` on reload, as the same run did
      print for a `Secure` cookie on a plain-http LAN address; and `<<PROXY 403>>` or `/login`.
- [x] Kill conditions T1 to T9 were committed in `9a3ca483` before any check and not edited since.
- [x] **Failure Truth** — a wrong secret or a database outage closes the admin area and nothing else; a
      member without an `auth_accounts` row is told their password is wrong.
- [x] **Reversibility** — promote the previous build. It reads `users.passwordHash`, which every write
      still updates. Everybody signs in again.

### Verdict, step 3 (2026-12-23, on the finished tree)

SURVIVED: none of T1 to T9 fired.

- **T1, T2:** the raw output above. In this app, the production build signs in, reads, and signs out in
  Chromium.
- **T3:** the build succeeds with neither `BETTER_AUTH_SECRET` nor `DATABASE_URL`. Served without the
  secret, with its published development value, and without a database, four public pages answer 200 and
  the form signs nobody in, with a published password or another.
- **T4:** 155 small edits, each removing one protection, were run in scratch copies: 135 against the unit,
  component and integration suites, 20 against Postgres. 154 turned a test red. The other trims the
  cookie after the exactness check has refused it; trimming before that check turns one red.
- **T5:** no authorization test was weakened. Three claims went with what they were about: a sealed cookie
  still working in an outage (inverted, decision 1), the seeded login on an unseeded database, and
  "reads the user exactly once". A fourth changed: a tampered or expired cookie on `/admin/members` is
  still refused, by the page's 401 and no longer by the proxy's redirect to the sign-in form.
- **T6:** Postgres stopped under the running build. The console and its tabs stayed, each section said it
  could not be loaded, a correct password was answered "unavailable", four public pages answered 200, and
  the same cookie worked again once Postgres did.
- **T7:** the token was in none of 153 response bodies, nor in `localStorage`, `sessionStorage` or
  `document.cookie`.
- **T8:** `backfill.sql` gives a member without a sign-in row one that opens with their password. The build
  on `main` signs in with a password chosen on this one.
- **T9:** a suspended member is refused with the session row deleted and with it kept, and stays refused
  after reactivation.

**Not verified:** A4 and A5 above; anything on Vercel, Preview or production; `package-lock.json`, which
this repository's settings keep agents from reading.

**Settles when:** step 5 of the plan has merged, or a kill condition fires and the plan is dropped.
