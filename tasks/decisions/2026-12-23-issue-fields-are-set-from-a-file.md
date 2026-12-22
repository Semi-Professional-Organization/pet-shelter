# Issue fields are set from a file

**Decided:** 2026-12-23

The owner asked for issue grouping to be made repeatable by script, with labels and GitHub's other
fields included. `scripts/issue-fields.mjs` (`npm run issues:fields`) makes each open issue's type,
Priority, Effort and labels match `.github/issue-fields.json`, the way
`2026-10-21-issue-groups-are-native-sub-issues.md` does for parents: dry run from the working copy,
`--apply` from the default branch, then a fresh read that must match.

**The file wins.** A value changed on GitHub is put back on the next `--apply`, unless
`--pull <number>` takes it into the file first. The dry run shows every such change. The file has to
say so, though: a value it leaves out is left alone and noted, `null` clears one, and an unfinished
entry removes no labels, so a bare entry for a new issue cannot wipe what a person set on it. *Rejected:*
filling only empty values, which would leave two places to look for the truth.

**A second script and file.** The grouping planner orders links against GitHub's tree rules; setting
a value has none of that, and mixing them would put 128 issues' values in a file about 16 groups.
The two share `scripts/lib/gh.mjs`.

**Every issue needs** a type, a Priority, an Effort, an `area/` label and exactly one `model/` label.
An issue with sub-issues carries no Effort or `model/`, since its sub-issues do. These describe what
was already there: all 88 open issues that had been filled in by hand met them. A gap is a note in
the dry run, not a failure. Group parents, and the `ledger` and `group` labels, belong to other
scripts and are left alone.

**Left out, on purpose** (what GitHub offered on 2026-12-23):

- **Assignees:** who does the work is agreed between people, not set by a file.
- **Start and target dates, milestones, "blocked by" links:** they exist, and no open issue uses one.
- **Projects boards:** the token `gh` holds here has no project scope, so none could be read. Type,
  Priority, Effort and labels belong to the issue, not to a board.

**What would reverse this:** people changing these values on GitHub more often than in the file, so
that `--apply` mostly undoes them.
