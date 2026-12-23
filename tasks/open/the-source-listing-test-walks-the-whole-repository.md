# The source listing's test walks the whole repository, ignored folders included

**Status:** open · opened 2026-12-23 · from the review of the pull request for #344, rated Low; the half of #460's first item that it left

One case in `tests/unit/sourceTree.test.ts` calls `repoFiles(".", ["mts"])` to show that the root can be
listed. The listing in `tests/support/sourceTree.ts` skips only `node_modules` and `.git`, so that call
also walks `.next/`, `scratch/` and anything else git ignores. It costs time, and it can fail for a
reason of its own: a build that deletes a folder under `.next/` between the moment the walk sees it and
the moment it opens it makes `readdirSync` throw. That was read in the code, not reproduced. No guard
lists the root today.

**Settles when:** no test lists the root, or the listing leaves out what git ignores.
