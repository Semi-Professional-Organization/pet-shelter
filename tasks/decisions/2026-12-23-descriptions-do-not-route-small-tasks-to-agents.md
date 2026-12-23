# Agent descriptions do not route small tasks, so agents are named

**Decided:** 2026-12-23 · settles issue 48, opened 2026-08-31

## What was run

Six fresh Claude Opus sessions, each in its own clean clone. Every prompt allowed subagents and named no
agent or skill. The condition was written first: routing fails for a task if the agent meant for it is
the first pick in fewer than two of its three runs.

| Task | Agent meant for it | Picked it |
|---|---|---:|
| Test one assumption whose kill condition is already written | `spike-runner` | 0 of 3 |
| Cover an existing function with tests | `test-writer` | 0 of 3 |

No session started any agent from the roster or loaded `midwife`. They did the work themselves, and at
least two of the three test-writing sessions loaded the `test-harness` skill. Two of those three were
stopped at the time limit, during `npm ci`, after they had written their tests.

Both tasks were small, so this does not say what happens with a large one.

## What follows

The standing rule stays: name the agent or skill you want. `AGENTS.md` now says why. The descriptions are
not tuned, because nothing here shows that wording was the reason: working alone may simply have been
the cheaper choice.
