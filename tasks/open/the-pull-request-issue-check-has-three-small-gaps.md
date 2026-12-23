# The pull request issue check has three small gaps

**Status:** open · opened 2026-12-23

`scripts/check-pr-issues.mjs`, with its rules in `scripts/lib/prIssues.mjs`. The review of the
change that taught it to read commit messages found these, all minor. Each was run against the
module by the reviewer.

- **A closing keyword in the title is not read.** The title is read for issue numbers only. For a
  pull request with more than one commit the title becomes the subject of the squash, so
  `fix(pets): Resolve #5 crash` over a description saying `Part of #5` passes, and the merge closes
  #5. The same words in a commit message now fail. This gap is older than that change.
- **The advice is wrong for an issue linked by hand.** GitHub's list of what a merge closes also
  holds issues linked from the pull request's sidebar. When the description says `Part of #1` and
  #1 is linked there, the check fails, correctly, but tells the author to reword a sentence that
  does not exist. The link has to be removed in the sidebar.
- **A list runs on across a table cell.** A `Refs` or `Part of` list may now continue over one line
  break, so that a wrapped list is read whole. The end of a table cell is also one line break in
  the text the check reads. A row with `Refs #1,` in one cell and `#2` in the next counts #2 as
  declared. Before the change #2 was reported. The same holds after a `<summary>`.

**Settles when:** each is fixed with a test, or accepted as a limit in the `ceiling:` comment of
`scripts/lib/prIssues.mjs`.
