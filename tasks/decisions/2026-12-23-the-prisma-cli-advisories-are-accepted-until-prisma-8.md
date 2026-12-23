# The advisories in Prisma's CLI are accepted until Prisma 8

**Decided:** 2026-12-23, by the owner. Settles
`tasks/open/prisma-pins-an-effect-version-with-a-redos-advisory.md`.

`npm audit` reports four high findings from two advisories, both through exact pins in `prisma`
7.10.1:

- GHSA-7589-6fvf-x4pw: a slow regular expression in `effect` up to 3.22.0
  (`Schema.TemplateLiteral`). `@prisma/config` pins 3.20.0.
- GHSA-f763-mv98-7rv9: SQL injection in `mysql2` up to 3.24.6, on a MySQL server that runs with
  `NO_BACKSLASH_ESCAPES`. `prisma` pins 3.24.4.

## Why they can wait

- **Neither package is in the built site.** In a production build on 2026-12-23, no server or browser
  file contained `effect`'s template-literal code or `mysql2`, and no trace file listed either
  package. The same searches did find `zod` and `@prisma/client`, so they could have found these.
- **Nothing here imports either package:** not `src/`, `prisma/`, `scripts/`, `tests/` or
  `prisma.config.ts`.
- `@prisma/config` loads `effect` when a developer or a build runs the Prisma CLI. Its own code does
  not name `TemplateLiteral`. The input is a file this repository writes.
- This application connects to Postgres only.

## What was not chosen

- **Upgrading now.** `prisma` 8.0.1, published 2026-12-22, has neither pin. The newest
  `@prisma/client` and `@prisma/adapter-pg` were still 7.10.1, so moving is a migration with its own
  plan, not a version bump.
- **An `overrides` entry.** It would replace versions Prisma pins exactly, and leave the CLI that
  runs our migrations untested, to clear a warning about code that is not reached.
- **`npm audit fix --force`.** It installs the major version above.

## What stays visible

`npm audit` keeps reporting the four findings, and Dependabot's alert 111 (`mysql2`) stays open, with
its update job failing, until Prisma moves or the owner dismisses the alert as not used.

**Look again** when `@prisma/client` 8 is the `latest` on npm, or if any code here starts to import
`effect` or `mysql2`.
