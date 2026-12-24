# Vercel Deployment & Verification Runbook

How to provision this app's environment on Vercel, and — the part that matters — how to prove a
deployment is actually reading the database rather than silently serving the demo fixtures.

**The governing fact:** exactly one missing variable fails the build. Every other one degrades into
something that looks like success. A green deployment is not evidence that the app works.

---

## 1. Which failures are loud, and which are silent

| Variable | Missing in production | Where |
|---|---|---|
| `SESSION_SECRET` | **Build fails.** `SecretConfigurationError` while collecting page data | `src/lib/security/crypto.ts:7` resolves it at module load; `next build` imports every route module |
| `BETTER_AUTH_SECRET` | **The site serves, and nobody can sign in at `/admin/login`.** The form says sign-in is unavailable. The boot logs one `[security/secrets]` line naming it | `src/lib/server/auth.ts` resolves it on first use |
| `DATABASE_URL` | **Silent on the public site.** Serves `src/data/pets.json` fixtures. Staff sign-in is unavailable | `src/lib/server/petRepository.ts` |
| `RESEND_API_KEY` | **Silent.** Emails "sent", audit row written with `simulated: true`, nothing delivered | `src/lib/email.ts:65` |
| `EMAIL_FROM` | **Silent.** From-address stays on Resend's shared sandbox sender | `src/lib/email.ts:31` |
| `SHELTER_NOTIFICATION_EMAIL` | **Silent.** Application notices go to a default address nobody owns | `src/lib/email.ts:30` |
| `NEXT_PUBLIC_APP_URL` | **Silent.** Email links point at the default host | `src/lib/email.ts:34` |

`SESSION_SECRET` is resolved at module scope, and only module scope runs during a build:
`next build` compiles `instrumentation.ts` but never calls `register()`. The boot checks it again
through `assertSecretsConfigured()`. In the runtime log, search for `SecretConfigurationError` (a
refused boot, unless its line starts with `[auth]`), for `[security/secrets]` (a warning, with the site
serving) and for `[auth] Staff sign-in is unavailable` (a bad `BETTER_AUTH_SECRET`, or no database). On
Vercel the boot is each function's cold start, so load a page first, then search.

> `EMAIL_FROM` is the name the code reads. Do not set `SENDER_EMAIL` — nothing reads it.

> **`STAFF_INVITE_SECRET` is retired.** #322 (2026-12-16) replaced staff sign-up by invite code
> with an access request that a Super Admin approves on `/admin/members`, so nothing reads the
> variable. Once #322 is deployed, delete it from every Vercel environment (Settings → Environment
> Variables). Leaving it set is harmless: the boot neither checks nor logs it. A build from
> before #322 still reads it: an Instant Rollback keeps the value that deployment was built with,
> and a redeploy of the old code needs it set again (16+ random characters), or that build refuses
> staff sign-up and logs why at boot. Either way back also needs the migration's `rollback.sql`
> ([RUNBOOK_RELEASE_AND_ROLLBACK.md §4](RUNBOOK_RELEASE_AND_ROLLBACK.md#4-rolling-back-the-database)).

> **`ADMIN_SECRET_KEY` is retired.** #377 (2026-12-23) removed the `admin_session` cookie it
> unlocked, so nothing reads the variable. Once that change is deployed, delete it from every
> Vercel environment. Leaving it set is harmless to the new build.
>
> **A deployment built before #377 still accepts the cookie, with the key it was built with.** Vercel fixes a
> deployment's variables when it is created, so deleting the variable does not reach one that
> already exists, and an Instant Rollback to one brings the cookie back. After such a rollback, go
> forward again as soon as the reason for it is fixed. The same deployments also answer at their own
> addresses, so confirm Deployment Protection covers those, or delete the ones no longer wanted.

---

## 2. Provisioning

Vercel → Project → Settings → Environment Variables → **Add New**. Create each entry scoped to a
single environment; a name may appear more than once as long as scopes do not overlap.

### Production

All seven from §1. Generate each secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`src/lib/security/secrets.ts` enforces a minimum of 32 characters for `SESSION_SECRET` and
`BETTER_AUTH_SECRET`. Each is also refused at any length when set to a value this repository has
published for a secret (a development default, an old `.env.example` placeholder, a former hardcoded
fallback), exactly in letter case and with or without surrounding quotes. A value made only of quote
marks, backticks, whitespace or invisible characters (`""`, a zero-width space) counts as unset and is
refused too. Any other value is used as typed, quotes included, with surrounding whitespace trimmed. A
value equal to its `DEV_SECRET_DEFAULTS` entry is rejected, including with the `.env.example` quotes
left on, which is why `.env.example` publishes that exact default — copying the file verbatim into
production refuses to boot by design. A refused `BETTER_AUTH_SECRET` on its own does not stop the boot:
it closes staff sign-in.

### Preview

Only three, and **all different from production**:

| Variable | Value |
|---|---|
| `SESSION_SECRET` | Freshly generated, distinct from production |
| `BETTER_AUTH_SECRET` | Freshly generated, distinct from production. Without it nobody can sign in to a preview |
| `DATABASE_URL` | A **separate Neon branch**, never the production string |

Deliberately omit `RESEND_API_KEY` in Preview. Without it `src/lib/email.ts` returns
`{success: true, simulated: true}` before reaching the Resend call, which is the only thing stopping
a preview deploy from emailing real applicants at their real addresses. With the key omitted,
`EMAIL_FROM` and `SHELTER_NOTIFICATION_EMAIL` are unused, so omit those too.

Preview URLs are per-deployment, so no fixed `NEXT_PUBLIC_APP_URL` is correct there. Omit it.

### Two traps

- **Never copy the `NODE_ENV` line** from `.env.production.enc` into Vercel. Vercel sets it per
  environment; overriding it makes builds behave unpredictably.
- **`NEXT_PUBLIC_*` is inlined at build time.** Adding or changing `NEXT_PUBLIC_APP_URL` after a
  deploy requires a rebuild, not a restart.

### Where the values live

`.env.production.enc` (`npm run secrets:edit:prod`, needs the age private key) holds most of them.
It does **not** carry `BETTER_AUTH_SECRET`, `EMAIL_FROM`, `SHELTER_NOTIFICATION_EMAIL` or
`NEXT_PUBLIC_APP_URL`, so it is not a complete production config on its own.

> **Do not run `npm run secrets:decrypt:local`** to read them. The `decrypt-to-local` case in `scripts/secrets.mjs` is a bare
> `fs.writeFileSync` — it overwrites `.env.local` wholesale with no merge and no backup, destroying
> any key the encrypted file lacks.

---

## 3. Verifying a deployment actually read the database

A green build proves only that `SESSION_SECRET` was set. Do this every time.

### Step 1 — count the rows

Neon Console → SQL Editor → select the **production** branch → run:

```sql
SELECT count(*) AS pets, min(id) AS sample_id FROM pets WHERE "isArchived" = false;
```

The table is `pets`, lowercase — the Prisma model is `Pet` with `@@map("pets")`
(`prisma/schema.prisma:107`).

### Step 2 — count the prerendered routes

In the build log, find the `/pets/[id]` block:

```
├   /pets/[id]
│ ├ ● /pets/pet-001
│ ├ ● /pets/pet-002
│ └ ● [+6 more paths]
```

### Step 3 — compare the two numbers

`generateStaticParams` (`src/app/pets/[id]/page.tsx`) lists every pet that is not archived. **The prerendered path count must equal the non-archived row count.**

| Observation | Meaning |
|---|---|
| Counts match | The build read the database. Good. |
| No `/pets/...` paths under the route, with pets in the table | The build could not read the database. The site still works, but `/` was built from fixtures. Go to §4. |
| Path count equals the number of entries in `src/data/pets.json` | The build had no `DATABASE_URL`, or the database was seeded from that file. Go to §4. |

**Do not use the ids to decide this.** `prisma/seed.ts:5` seeds from that same JSON, so a correctly
seeded database also contains `pet-001`-style ids. The ids look identical either way; only the
count separates them.

### Why the failure is invisible

The home page reads the pets with `getServerPetsAsync` (`src/lib/server/petRepository.ts`), which
answers a failed query with the fixtures, and in a production build logs nothing. The profile list
asks the same reader to refuse instead, so a failed query leaves a
`[Database Store] Prisma pet query failed` line in the build log and no profile paths. An empty table
also gives no paths, without that line.

---

## 4. Fixture fallback: what to check, in order

Work down the list; each item is cheap and rules out the one below it.

1. **Is the connection string pointing at the branch you queried?** Reveal the Production
   `DATABASE_URL` in Vercel and compare its hostname to the Neon branch's. Must be the same branch,
   and the **pooled** host (contains `-pooler`).
2. **Is it pointing at the right *database within* that branch?** A Neon branch can hold more than
   one; the console defaults to `neondb`. A correct host with the wrong database name gives a
   successful connection, a missing `pets` table, a failed query, fixtures on `/` and no profile paths,
   the same as an unreachable database. Check the path segment after the host, not just the host.
3. **Did the deployment reuse a cached build?** `generateStaticParams` does not re-run if the route
   output came from `.next/cache`. Redeploy with **Use existing Build Cache** unticked. A deployment
   created before the variable was added also never sees it — env vars are applied at build start.
4. **Is a Neon IP Allow list blocking the build container?** Your console query succeeds from your
   own address while the Vercel builder is refused. Neon → Settings → IP Allow.
5. **Is the compute cold?** `src/lib/server/prisma.ts` allows 10s to connect
   (`DB_CONNECT_TIMEOUT_MS` overrides it). A suspended Neon compute that wakes slowly exceeds it.
   Run any query in the console first to wake the branch, then redeploy.

---

## 5. What a green deployment still does not give you

- **Uploads.** `/api/upload` stores nothing in any configuration — the S3 and Cloudinary providers
  return success without uploading, and no storage SDK is even a dependency. See
  [`TARGET_UPLOAD_STORAGE_STUBS.md`](../tasks/TARGET_UPLOAD_STORAGE_STUBS.md). Do not set
  `STORAGE_PROVIDER` hoping to fix it; that converts a visible error into a silent one.
- **Fresh pet pages.** The `/pets/[id]` routes are prerendered with no `revalidate`. A pet added in
  admin renders on demand (there is no `dynamicParams: false`), but a deleted one keeps its page
  until the next deploy, and the listing reflects the build-time snapshot.
- **Email.** Confirm `EMAIL_FROM` is an address on a domain verified in Resend. An unverified
  domain fails at Resend, not in this app.

---

## 6. Worked example — 2026-09-03

Production build was green. The `/pets/[id]` block listed **10** paths. The database reported:

```
 pets | sample_id
------+-----------
    8 | pet-001
```

`src/data/pets.json` contains exactly 10 entries. Ten prerendered paths against eight rows meant the
build had not read the database — the site was publishing two pets that no longer existed. The
`pet-001` sample id was a red herring: that database had been seeded from the same fixture file and
then diverged by two rows.

The connection string was confirmed to match the queried branch, which eliminated §4 item 1 and
pointed at items 2–5.
