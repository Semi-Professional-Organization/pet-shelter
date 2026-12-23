# Four ops scripts check their invocation by real path, not with the shared rule

**Status:** open · opened 2026-12-23

A script module that tests also import decides whether to run its CLI by looking at
`process.argv[1]`. The shared rule is `scripts/lib/invokedAs.mjs`. Since 2026-12-23 the agent
scripts, the issue scripts, `commit-msg.mjs`, `ledger-issues.mjs` and `check-doc-invariants.mjs`
all follow it, the middle two through a copy that `tests/unit/scriptInvocation.test.ts` runs against
the helper.

Four newer scripts each compare the path of the running file with the module's own path instead:

- `scripts/ops/merge-check.mjs` and `scripts/ci/lib/pr-facts.mjs`: both paths made real first, so a
  run through a symbolic link counts.
- `scripts/ops/agents-list.mjs`: `resolve(process.argv[1])` against the module path, no real path.
- `scripts/ops/review-candidate.mjs`: the module URL against `pathToFileURL(process.argv[1])`.

These are stricter than the shared rule, not looser: none is fooled by `myscripts/<name>.mjs`. They
differ from it, and from each other, on a symbolic link and on letter case. On Windows,
`node Scripts/ops/agents-list.mjs` is expected to run nothing, where the shared rule would run it.
That was read in the code and not run. No failure has been seen from any of the four.

Left out of the change that aligned the three older scripts, which was limited to those three.

**Settles when:** the four use the shared rule, or the shared rule takes on the real-path
comparison and all callers use that, or the difference is accepted and recorded as a decision.
