# The issue scripts have small gaps left by their review

**Status:** open · opened 2026-12-23

Two review passes of the change that fixed five faults in the issue scripts found these. All are
minor, none was fixed there, and each was run against the code by a reviewer unless marked.

In the pull request issue check, `scripts/lib/prIssues.mjs`:

- **A closing keyword in the title is not read.** The title is read for issue numbers only. For a
  pull request with more than one commit the title becomes the subject of the squash, so a title
  saying `Resolve` before an issue number, over a description saying `Part of` for the same issue,
  passes, and the merge closes the issue. The same words in a commit message fail. This gap is
  older than the change.
- **The advice is wrong for an issue linked by hand.** GitHub's list of what a merge closes also
  holds issues linked from the pull request's sidebar. When the description says `Part of` for an
  issue linked there, the check fails, correctly, but tells the author to reword a sentence that
  does not exist. The link has to be removed in the sidebar.
- **A list runs on between blocks of raw HTML.** A `Refs` or `Part of` list may continue over one
  line break, so that a wrapped list is read whole. Markdown paragraphs, list items and table cells
  end with two, and stop a list. Blocks written as raw HTML with nothing between them
  (`<p>Refs` one issue`,</p><p>`another`</p>`), and `<dt>` before `<dd>`, end with one, so the
  second issue counts as declared. Before the change it was reported. That GitHub links an issue
  number inside raw HTML was not observed.
- **A commit message is read more narrowly than GitHub may read it.** The keyword and the number
  must share a line, `GH-7` is not read, and a number followed by a hyphen is skipped. Whether
  GitHub closes an issue in each case is not known: none was tried on GitHub. Commit bodies here
  wrap at 72 columns, so a keyword at a line end is ordinary.
- **The closing keyword is spelled twice and the copies differ.** Read from a description, a space
  may stand before the colon (`Fixes :`); read from a commit message, it may not.

In the other scripts:

- **A comment overstates the ledger workflow's trigger.** `scripts/ledger-issues.mjs` and
  `scripts/lib/invokedAs.mjs` say the workflow "starts only when this file changes". It also starts
  on a change under `tasks/open/`, on a change to the workflow file and by hand. What is true, and
  what the comment is for: an edit to an imported helper alone would not start it.
- **The grouping dry run no longer names its closed members.** One note counts them. When a ledger
  entry is renamed, the reader is told to put the new issue in "that member's group" and has to
  find the closed member and its group by hand.

**Settles when:** each is fixed with a test, or accepted as a limit in a `ceiling:` comment beside
the code it describes.
