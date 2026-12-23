---
name: grill-me
description: >
  Interview the owner relentlessly about a plan, decision, or design until every branch of the
  design tree is resolved. Use only when the owner types /grill-me (Codex: $grill-me).
  User-invoked: never start it in a session with no human.
disable-model-invocation: true
---

# Grill me: resolve the design tree before the work

The owner invokes this skill by typing `/grill-me` (Codex: `$grill-me`). The ask is the message
that names the skill, without the name. When the message holds nothing else, use the owner's latest
request in the conversation. When there is no such request, ask for the ask and stop.

## Before the first question

Read `AGENTS.md`, the relevant `tasks/decisions/` entries, the code, tests, contracts, and
open pull requests that touch the area. Facts are the agent's job. Do not ask the owner for a fact
that the repository, a tool, or a test can answer.

Do not create an issue, a decision record, or code during the interview. The owner can ask for a
record at the end. `AGENTS.md` still governs issue creation: ask first.

## The design tree

Every plan branches into decisions, and each decision depends on decisions above it. Work the tree
in rounds.

The **frontier** is every question whose prerequisites are already settled. Ask the whole frontier
in one round, numbered, and give a recommended answer for each. Wait for the owner's answers before
the next round.

```text
Q1. <question title>: <question body>
Recommendation: <the answer you would choose, and why>

Q2. <question title>: <question body>
Recommendation: <the answer you would choose, and why>
```

Word each question so that "yes" accepts the recommendation. A question whose answer depends on
another question still open in this round belongs to a later round. A question whose answer does
not change the work is noise and is dropped.

After each round, recompute the frontier. Settled decisions push it outward. Stop when the frontier
is empty and the owner confirms shared understanding.

## What the owner owns, and what the agent owns

The owner owns decisions: scope, trade-offs, acceptance, risk, priority, and what "good" means.
The agent owns facts and options. For each material option, state the consequence of choosing it.
Do not hide a trade-off in a recommendation.

When the owner says "I do not know", treat it as a real answer. Name the smallest experiment,
prototype, or read that settles it, and propose that instead of guessing.

## Boundaries

- `deepen` rewrites the ask in one pass. This skill resolves the design tree over rounds. Do not
  run both on the same ask without a reason.
- `socrates-requirements` is the independent ambiguity specialist. It can produce a formal packet with no human.
  Use it for material ambiguity that needs independent scrutiny, whether or not the owner is
  available. This skill is the owner conversation.
- When `ambitious` is active, its discovery owns the goal, the money moment, and the stretch
  targets. Do not repeat a question it already settled. Grill the remaining design tree.
- `grill-with-docs` is not a separate skill here. If the owner wants the decisions recorded, write
  a decision record in `tasks/decisions/` at the end, or ask Seshat to do it. Do not invent a
  second decision-record location or a glossary convention.

## Output

End with a short summary:

- Decisions settled, one line each.
- Open questions and what settles them.
- The next action, and who owns it.

Do not start implementing until the owner confirms the shared understanding.
