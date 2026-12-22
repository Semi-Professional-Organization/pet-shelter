# TypeScript runs as 7 beside 6, and ESLint 10 runs ahead of its plugins

**Decided:** 2026-12-23, by the owner asking for every major upgrade in one pull request. The shape
of each below was chosen while doing it.

- **Two TypeScript packages.** `typecheck` runs TypeScript 7 (`@typescript/native`). The
  `typescript` name stays on 6.0 (`@typescript/typescript6`), because `typescript-eslint` and
  `eslint-config-next` accept versions below 6.1 only, and two source-reading tests use the
  JavaScript API. `next build` uses 6.0 as well, so the two compilers can disagree; `typecheck` is
  the gate. Drop the 6.0 package when `typescript-eslint` accepts 7.
- **ESLint 10.** `eslint-plugin-react`, `-import` and `-jsx-a11y` declare support up to 9, so npm
  prints peer warnings. Their rules were seen firing on planted violations. If one breaks, going
  back to `eslint@^9` needs nothing else changed.
- **Node floor** is `^22.22.2 || ^24.15.0 || >=26`, set by jsdom 31.
- **Held back:** `@types/node` follows the Node major in `.nvmrc` (24), and Prisma 8 was still a
  release candidate.
