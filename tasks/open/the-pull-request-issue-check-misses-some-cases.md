# The pull request issue check misses some cases

**Status:** open · opened 2026-12-23

`scripts/check-pr-issues.mjs` (the last step of the `Commit messages` job). The last review found
these, all minor; each was reproduced against GitHub's Markdown renderer unless marked.

It passes when it should not:

- It does not read commit messages. This repository squashes with them, so a commit saying
  `Closes #N` should close that issue even where the description says `Part of #N` or `No issue`
  (GitHub's documented behaviour, not probed here).
- It does not compare `Part of` or `Refs` with GitHub's list of what will close. "Part of #1. This
  does not fix #1." passes, and the merge closes #1.

It fails when it should not (the author can reword):

- A `Refs` or `Part of` list wrapped onto a second line stops at the line break.
- The description GitHub's Revert button writes declares nothing; add `No issue`.
- `No issue!`, and `No issue` followed by an unspaced dash, are not read as declarations.

**Settles when:** each is fixed, or accepted as a limit in the `ceiling:` comment of
`scripts/lib/prIssues.mjs`.
