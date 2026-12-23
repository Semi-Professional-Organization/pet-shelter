# Nobody can recreate `master`

**Decided:** 2026-12-23, by the owner. Settles
`tasks/open/the-first-ledger-mirror-on-main-and-production-deploys-are-unobserved.md`.

The default branch became `main` on 2026-10-28, and ruleset "Basic" protects only the default
branch. A clone made before that could push its local `master` and so create an unprotected branch.

The owner added a second ruleset, "Restrict Master": active, for `refs/heads/master`, with
"Restrict creations" and "Block force pushes", and nobody on the bypass list. Read back the same day:
`gh api repos/Semi-Professional-Organization/pet-shelter/rules/branches/master` lists `creation` and
`non_fast_forward`. No push was tried against it.

## What the entry also asked, and what was observed

- **Would such a push reach production?** It should not have. Every merge to `main` that Vercel
  built on 2026-12-23 is recorded on GitHub as a Production deployment, and Vercel's documentation
  describes a single production branch and a preview for every other one. Vercel's own setting was
  not read, and with the branch blocked nothing here depends on it.
- **Do the ledger mirror and production deploys work from `main`?** Yes, both observed on
  2026-12-23: the mirror run for `84210c5e` succeeded, all 102 ledger issues linked the organization's
  repository on `main`, and GitHub records a successful Production deployment for the same commit.

## Reversible, and why someone might

Delete the ruleset if a branch named `master` is ever wanted. A clone made before the rename now gets
a refused push instead of a new branch; CONTRIBUTING's "Clones made before the rename" has the repair.
