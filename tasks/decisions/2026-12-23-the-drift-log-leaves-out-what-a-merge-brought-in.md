# The drift log leaves out what a merge brought in

**Decided:** 2026-12-23 · settles issue 51, opened 2026-09-11

After a merge on 2026-09-11 the log credited 201 paths to a session that had changed about 60 of
them. Run against scratch repositories, both hooks showed why: a merge that finishes by itself logs
nothing, but one that stops on a conflict logged every incoming file, and logged them all again when
the merge was committed.

Now, while a merge is in progress, a path is left out when it is staged, untouched since, and holds
exactly what git's automatic merge of the two sides holds. A resolved conflict and an edit made during
the merge are still recorded.

Both hooks now take their list of changes from `scripts/lib/driftChanges.mjs`. They had kept separate
copies, and the copies had drifted apart. With the shell in a subfolder, the Claude hook recorded an
edit nobody had made and then missed a real one; it also missed a second edit to a file whose name
git quotes. The Codex hook had neither fault.

The limits: a squash merge, a rebase and a cherry-pick are still recorded in full. For those, compare
the log with `git diff --name-only <merge-base> HEAD`: a logged path that is not in it was restored or
deleted before the commit.
