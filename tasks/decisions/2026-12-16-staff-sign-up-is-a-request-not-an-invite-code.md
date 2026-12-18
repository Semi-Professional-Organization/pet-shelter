# Staff sign-up is a request, not an invite code

**Decided:** 2026-12-16, by the owner (#322, plan revisions 2 and 3 in its first two comments).

## What changed

- **Signing up creates no account.** The staff sign-up form on `/admin/login` records an access
  request and signs nobody in. A request is a `users` row with status `PENDING`, an unusable
  password hash of the kind an invited member gets, `accessRequestExpiresAt` 7 days ahead, and an optional
  `accessRequestNote` of at most 300 characters for the approver.
- **A Super Admin decides.** Approve and Reject on `/admin/members` need `MANAGE_MEMBERS`, which
  only `SUPER_ADMIN` holds; "Admin" is the legacy `ADMIN` role, which `normalizeRole` folds onto
  it. Approving a live request turns it into an ordinary `INVITED` member with the chosen role
  (any canonical role, Staff preselected) and sends the existing invitation email. The person sets
  their password at `/admin/invite`, so **the emailed link is what proves they own the address**.
- **A rejected request is kept.** Status `REJECTED`, with its name, email and note. Who rejected
  it, and when, is in the audit log (`MEMBER_REQUEST_REJECTED`).
- **Requests lapse after 7 days**, lazily: the row stays `PENDING` and `accessRequestExpiresAt` is
  in the past. A lapsed request can be rejected but not approved, and the same address asking
  again renews it. Inviting the address from the member screens reuses a `PENDING` (live or
  lapsed) or `REJECTED` row instead of refusing it as a duplicate.
- **Every accepted request gets the same reply**, whether the address is new, already a member,
  already pending or rejected, so the reply's wording never says who is staff. That is all it
  guarantees. The 25-request cap and response timing can still tell a known address from a new
  one, slowly, and sign-in timing on the same page already reveals which addresses have
  accounts, far faster. All are recorded limits:
  `tasks/open/the-public-access-request-form-has-known-limits.md` and
  `tasks/open/sign-in-timing-reveals-which-addresses-have-accounts.md`. What actually happened is
  in the audit log only (`AUTH_ACCESS_REQUESTED`, `details.outcome`).
- **At most 25 live requests.** Beyond that the form gives a neutral refusal, so a flood cannot
  bury real requests. The existing shared budgets (10 a minute per address, 5 a minute per email,
  in Postgres, failing closed) still apply.
- **Every active Super Admin is alerted** by email, at most once per 10 minutes across every
  server instance. The alert carries a count of live requests and no text the requester typed.
- **`STAFF_INVITE_SECRET` is gone**: `getStaffInviteSecret`, its boot check, its development
  default, `PUBLISHED_INVITE_CODES`, and `allowShort`, which only it used. `assertSecretsConfigured`
  checks `SESSION_SECRET` (fatal) and `ADMIN_SECRET_KEY` (logged) exactly as before. The removed
  secret's development default and old placeholder stay on the deny list for the two remaining
  secrets, because they are still public in git history. A deployment that still sets the
  variable is unaffected; operators can delete it after #322 deploys
  (`docs/runbooks/RUNBOOK_VERCEL_DEPLOY_VERIFICATION.md` §1).

## Why

- **The owner kept forgetting the code.** A credential its operator cannot recall is one they
  share loosely or cannot rotate.
- **A shared code leaks, and it granted at once.** Once forwarded, screenshotted or kept by a former
  volunteer, it gave anyone a working account, signed straight in, with nobody notified. Super
  Admins learned of a new account only by noticing a name on the Members page.
- **`STAFF` reads applicant personal data.** Even the lowest staff role can read adoption
  applications, which hold applicants' personal details, so every route to a staff account should
  pass a person who decides.

## What it supersedes

The registration halves of two decisions, both left as written:

- `2026-10-17-the-staff-invite-code-length-is-the-operators-call.md`: there is no code whose
  length to choose, and the risk the owner accepted there (no lower bound on a guessable code in
  front of applicant data) ends with it.
- `2026-10-27-only-the-session-secret-can-stop-the-boot.md`: its `STAFF_INVITE_SECRET` half. Its
  rule stands for the secrets that remain: a bad `SESSION_SECRET` stops the boot, and a bad
  `ADMIN_SECRET_KEY` is logged and disables only the legacy `admin_session` cookie.

## The rollback hazard

The migration (`prisma/migrations/manual/20261216_staff_access_requests/migration.sql`) adds
`PENDING` and `REJECTED` to `UserStatus` and two nullable columns to `users`. It must be applied
to production **before #322 merges**, because `main` deploys on merge. Deployed without it, staff
sign-in and existing sessions keep working (sign-in reads only the columns that existed before
#322), but every read that selects a new column fails: the request form answers "temporarily
unavailable", Approve and Reject fail, and the Members page shows "Could not reach the staff
database" with an empty roster. Inviting, role and status changes, and redeeming an invitation
fail with it, because they read the same columns.

Additive is not safe to roll back here, because the #322 code writes the new values. Once a
`PENDING` or `REJECTED` row exists, **a build from before #322 cannot decode it**: its Prisma
client throws on any read whose result includes one. Sign-in still works for every ordinary
account, so signing in shows nothing wrong. The Members page shows it: its roster read meets
every row, so it fails with "Could not reach the staff database" and an empty roster. And every
lookup of a requester's own address throws, so that address cannot sign in, sign up or be invited
there.

So `rollback.sql` beside it runs **twice: before an older build is promoted, and again once that
build is live**, because until then the #322 code is still serving and its public form can add
`PENDING` rows after the first run. It is idempotent. It moves every `PENDING` and `REJECTED` row
to `SUSPENDED`, which every build understands and which still refuses sign-in; none of those rows
has a usable password anyway. It leaves the enum values (PostgreSQL cannot drop one, and an unused
value is harmless) and the two columns (older builds never read them). The older build also
expects `STAFF_INVITE_SECRET` again: if the Vercel variable was deleted, staff sign-up stays
disabled there, logged at boot, until it is set.

## Reversible, and how

Yes, at the cost above. Run `rollback.sql`; put the older build live (Vercel's Instant Rollback,
or revert the #322 commits and redeploy); run `rollback.sql` again; set `STAFF_INVITE_SECRET` (16+
random characters) if it was deleted. Check the result by loading the Members page, not by signing
in. Requests already moved to `SUSPENDED` do not become requests again; the audit log keeps each
one.

## Deliberately not done

- **No CAPTCHA or other bot check.** The shared budgets and the 25-request cap bound what a flood
  can do to the approval list, and nothing is granted without a person approving it.
- **No retention rule for rejected or lapsed rows.** They keep a name, an email and a note
  indefinitely. The owner put a retention rule out of #322's scope.
- **No email to the requester on rejection.** Rejection is silent. A request does not prove its
  address, so such an email would go to whatever address was typed.
- **No trailing alert.** A request that arrives while the 10-minute alert window is closed gets no
  alert of its own; it is counted only when a later request opens a new window. The Members page
  is the source of truth. A trailing alert needs a scheduler this deployment does not have.
- **The per-email lockout stays open.** Anyone who knows an address can keep it from filing a
  request for a minute at a time: `tasks/open/a-shared-email-budget-can-lock-out-one-invitee.md`
  (#283). The rate-limit bucket names keep their `register` prefix, because renaming them would
  only reset every budget once.
