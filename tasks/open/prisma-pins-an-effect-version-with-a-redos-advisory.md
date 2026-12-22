# Prisma pins an `effect` version with a ReDoS advisory

**Status:** open · opened 2026-12-17 · left by the Next.js security patch

After the Next.js 16.4.6 patch and `npm audit fix`, `npm audit` still reports three high findings,
all one advisory: GHSA-7589-6fvf-x4pw, a regular-expression denial of service in
`Schema.TemplateLiteral` in `effect` ≤ 3.22.0. The chain is `prisma` → `@prisma/config` →
`effect@3.20.0`. `@prisma/config` pins that exact version in every release, including the newest
(`8.0.0-rc.43` on 2026-12-17). npm's offered fix is a downgrade to `prisma@6.12.0`, a major change
in the wrong direction, so it was declined.

`effect@3.20.0` is also a dependency of `@hookform/resolvers`, which npm does not list in the
chain.

Exposure, reasoned and not measured (ASSERTED):
- `@prisma/config` loads `prisma.config.ts` for the Prisma CLI, at development, build and
  migration time, from input this repository writes. That is not a request path.
- Nothing in `src/`, `prisma/` or `prisma.config.ts` imports `effect`.
- The forms import `@hookform/resolvers/zod`, not the `effect` resolver, so the vulnerable schema
  code should not reach the browser bundle.

What has not been done is a check of the built bundles for `effect`.

An npm `overrides` entry forcing `effect` past 3.22.0 under `@prisma/config` would clear the
audit. It was not tried: it overrides an exact pin, and the Prisma CLI would then run untested.

**Settles when:** `npm view @prisma/config@latest dependencies.effect` prints a version above
3.22.0 and `prisma` is upgraded to that release, leaving `npm audit` with no high findings. Or an
owner decision to accept the advisory, or to override it, recorded in `tasks/decisions/`.

## `mysql2` is pinned the same way (2026-12-23)

`prisma` 7.10.1 also pins `mysql2@3.24.4`, which carries GHSA-f763-mv98-7rv9 (SQL injection when a
MySQL server runs with `NO_BACKSLASH_ESCAPES`). The patch is 3.25.0. Dependabot's security update
for it failed on 2026-12-22 for that reason, and will keep failing while the pin stands. This
application connects to Postgres only, so the MySQL driver should never be used (ASSERTED, not
checked in the built bundles). Settles with the same Prisma upgrade, or an `overrides` entry.
