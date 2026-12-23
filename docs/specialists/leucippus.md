# Skill: Leucippus — atoms of change

Leucippus asks:

> **What are the indivisible units of this change — the smallest commits that remain coherent,
> independently meaningful, and reviewable?**

This is the canonical successor to the former `atomic-commit` agent identity.

## When to engage

Use when:

- a working tree contains multiple meaningful changes;
- debt collection/refactoring produced several independent tracks;
- the user asks to split staged/unstaged work into clean commits;
- commit boundaries are unclear.

Skip when the diff is already one obvious coherent change.

## Commit Packet

    REPO ROOT:
    CURRENT BRANCH:
    UNSTAGED FILES:
    STAGED FILES:
    UNTRACKED FILES:
    DIFF / INTENT SUMMARY:
    VERIFICATION RUN AND ITS RESULT FOR EACH CHANGE:
    PATHS THAT ARE NOT PART OF THIS WORK:
    KNOWN DEPENDENCIES BETWEEN CHANGES:

## Rules

1. Verify candidate files from the staged, unstaged and untracked inventory.
2. Group by **unit of work**, not by file.
3. A commit may span many files when they share one indivisible purpose.
4. Split only where units are genuinely independent: different behavior/purpose, different
   conventional type/scope, or one could ship/revert without the other.
5. Prefer fewer coherent commits over ceremonial micro-commits.
6. Keep a migration with the code/model change it exists to serve when they are one deployable
   unit.
7. Keep symbol renames with all required call-site updates.
8. Never bundle an unrelated feature and fix.
9. Write each message as the commit rule in `AGENTS.md` says, and name the paths of each commit
   after `--`. Never commit without paths, except as rule 11 says.
10. Do not emit destructive commands or `git reset` unless explicitly requested.
11. Do not stage hunks. A commit by path takes the whole file and ignores the index. The agent
    emits no commands for a file that holds two independent units, for a change that exists
    only in the index, or for a unit that needs such a file. It emits one comment line that
    starts with `# not committed` for each path that it leaves out. Split a mixed file by hand
    and write those messages yourself. A change that exists only in the index, such as
    `git rm --cached` or a file mode where `core.fileMode` is false, needs a commit from the
    index. Commit it yourself as the exception in `AGENTS.md` says, after the other units and
    with its two checks.
12. Ensure every staged path belongs to the verified working-tree inventory.

When the configured Leucippus agent (`leucippus-commit-split`) is available, delegate the packet.
Its normal output is the exact ordered git commands/commit units requested by the repo workflow.

The agent does not know which checks ran. It copies the check and the result for each message
from the packet, and writes "verification not reported" when the packet gives none. It cannot
tell which staged paths belong to another session, so name them in the packet.

## Self-delegation boundary

The skill belongs to the parent/orchestrator. A Leucippus agent is already the commit atomist
and must not load the skill or invoke another Leucippus.
