# Hooks in agent files fire, with or without a matcher, but only in a trusted folder

**Decided:** 2026-12-23 · settles issue 59, opened 2026-08-31

`schema-auditor` and `atomic-commit` carry a `PreToolUse` hook in their own frontmatter. Until now
nobody had seen that hook run. All runs used Claude Code 2.1.355, with the failure conditions
written down first (commit `7ef9d1b6`).

## What was observed

- **The hook on `atomic-commit` fires and refuses.** Asked for `git tag --list`, which is harmless and
  matched by no permission rule, the agent got the hook's own refusal text. Seen twice: in a subagent
  of a running session and in a headless one. `git status --short` was let through.
- **A frontmatter hook with no `matcher` fires for every tool.** It logged `Read` and `Bash`; a second
  agent whose matcher named the shells logged `Bash` only.
- **None of this happens in a folder nobody has trusted.** The first run, in a scratch folder, was
  void: neither hook logged anything, in two attempts. The hooks reference says a project agent's
  frontmatter hooks run only after the trust dialog is accepted for the folder, and that a `-p`
  session does not count as accepting it. T3 worktrees of this repository behave as trusted.

## What follows

- In a new clone, until its trust dialog is accepted, both agents run with no guard. `schema-auditor`
  still declares no shell. Whether that declaration is enforced was not tested.
- A line in `claude-agent-guard.log` no longer proves the frontmatter hook ran, because the hook in
  `settings.json` writes the same line. A refusal does.
- Hooks in `settings.json` reload during a session. Hooks in agent files are read when it starts.

## Not done

The matcher stays in both files. Removing it would end the copy of `SHELL_TOOLS`, and would let the
hook refuse tools other than shells to `schema-auditor`. It also makes a hook that can block work run
on every call those agents make, so it is the owner's decision.
