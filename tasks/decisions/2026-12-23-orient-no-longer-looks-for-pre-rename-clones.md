# Orient no longer looks for clones made before the rename

**Decided:** 2026-12-23, by the owner · settles issue 237, opened 2026-10-30 · reverses the "one line pointing
at the repair steps" part of [the rename decision](2026-10-30-live-files-say-main-and-history-keeps-master.md)

The owner confirmed that no clone from before the rename of `master` to `main` is left. So the check in
`scripts/agent/orient.mjs` and the repair steps in `.github/CONTRIBUTING.md` are deleted, and three of the four
known gaps went with them. If an old clone does turn up, orient says there is no `origin/main` to compare
with, or counts against the `origin/main` it has; a fresh clone is the simplest repair.

The fourth gap is fixed. A failed `git fetch` empties `FETCH_HEAD` and gives it a new time, so orient could say
"as of the last fetch, 0 minutes ago" beside an `origin/main` that had not moved. Fetching a single commit, as
reviewers here do, had the same effect. Orient now takes the time only from a `FETCH_HEAD` that names `main`,
and says the time is no longer recorded when there is none.
