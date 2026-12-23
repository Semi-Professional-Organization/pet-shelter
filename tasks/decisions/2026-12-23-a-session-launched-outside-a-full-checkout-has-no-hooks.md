# A session launched outside a full checkout has no hooks, so it has no drift log

**Decided:** 2026-12-23 · settles issue 117, opened 2026-09-22

Some sessions in September and October left nothing in the drift log. The cause was where they were
launched, not the hook.

## What was observed

Two scratch runs with the real hook, on Claude Code 2.1.355, with the failure conditions written down
first (commit `7ef9d1b6`):

- **Launched in an unregistered folder under `.claude/worktrees/`**, a session wrote two files. No
  hook ran: no guard line, no drift line, no error.
- **Launched in a registered worktree**, a session wrote a file and it was logged. Then the worktree's
  `.claude` folder was moved away. Every later call failed to find `agent-guard.mjs`, and only the
  transcript shows that error.

So Claude Code wires the hooks from the `.claude/settings.json` of the folder a session is launched
in. No such file means no hooks. A folder removed under a running session leaves hooks that point at
a missing script. Both match the old record: `e2e-local-database-only` was a worktree, was removed on
2026-09-21 while sessions used it, and was left behind as an empty folder that later sessions were
launched from. That folder is gone now.

Since 2026-12-16 every main session that made a matched tool call has a drift state file: 28 of 28.

## What follows

- `orient` warns about such a folder, but its hook is not wired there either. It warns only when
  somebody runs `node scripts/agent.mjs orient` by hand.
- To check one session, look for `claude-agent-drift.<session id>.state` in the temp folder. If it is
  missing after a shell call, the log has recorded nothing, and `git status` is the only evidence.
- Removing a worktree that a session was launched from breaks that session's hooks without a word.

## Not established

What happened in each of the September and October sessions. Their transcripts are mostly deleted,
and only the mechanism was reproduced. In October a period of errors was followed by a period with no
sign of the hook, in one session; the runs above do not explain that change.
