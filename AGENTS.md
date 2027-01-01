<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Invariants

These state the **default** in every task and every lane. The `midwife` skill may narrow one only
where it says so explicitly and names the rule; an unmarked narrowing is a bug in that file, not a
licence.

1. **Triage first**, in order: RISK VETO → mechanical trivial → fast-path → routine/grave.
2. **Where verification exists, iterate.** Where it doesn't, experiment. Where experimentation is
   impossible, reason — and mark it as belief, not knowledge.
3. **Deliberation is the expensive resource.** Spend experiments freely.
4. **Never assume a result you didn't observe.** Structured returns with raw excerpts outrank
   prose summaries — including your own.
5. **Kill conditions are immutable** once registered.
6. **Three *distinct* failed hypotheses kill the design**, not the fourth hypothesis.
7. **Halting is for one-way doors only.** Everything else has an autonomous default.
8. **Tests are part of the system**, not part of the game.
9. **Memory lives in files, not in the chat.** Read `tasks/open/*.md` at session start (it also
   shows what concurrent sessions hold); write the ledger the lane requires before close.
   Contract: `tasks/README.md`.

They live here rather than in `CLAUDE.md` because every agent reads this file. **Cite them by
name, not by number** — `npm run docs:check` fails a numbered citation. Nine numbered rules in one
file and sixteen citations across eight others is precisely how they went missing on 2026-09-05,
with nothing erroring, including two citations inside the text that replaced them.

## Triage (resident — you classify before you load anything)

0. **RISK VETO** — touches a one-way door? → GRAVE regardless of diff size. Doors are listed in
   `.claude/templates/triage-rules.md`; consult it when this test might fire, not otherwise.
1. **Mechanical trivial** — rename, typo, format; no behaviour change → TRIVIAL, just do it.
2. **Fast-path** — one file or function, and you can name the *test case* that covers the
   behaviour before opening the file → FAST.
3. Anything else → ROUTINE or GRAVE, and you load the mechanics.

Restored 2026-09-08, verbatim from `e9f6f70`, and placed here for the same reason the invariants
are: these four tests run *before* the `midwife` skill loads, and a classifier that is not resident
cannot classify. Moving the invariants out of `CLAUDE.md` left these behind, so from 2026-09-05 to
2026-09-08 the triage invariant above named an order whose tests were defined in no file on
`master`, while `.claude/skills/midwife/SKILL.md` still cited `CLAUDE.md` for both.

For ROUTINE and GRAVE work, use the Midwife instructions for the active tool.
[Codex and Antigravity](.agents/skills/midwife/SKILL.md), [Claude Code](.claude/skills/midwife/SKILL.md)
and [Copilot](.github/skills/midwife/SKILL.md) each have their own version. Keep those
versions separate. Check shared skills with `node scripts/sync-agent-skills.mjs --check`.

## Obsidian Vault Integration

The workspace is connected to an active Obsidian vault via the Local REST API and MCP server:
- **Base Endpoint**: `https://127.0.0.1:27124`
- **MCP Endpoint**: `https://127.0.0.1:27124/mcp/`
- **Auth Header**: `Authorization: Bearer <OBSIDIAN_API_KEY>` — the real key is local-only;
  read it from `obsidian-api.http` (gitignored) or the Obsidian Local REST API plugin settings.
  Never commit the literal value.
- **Target Project Folder in Vault**: `Areas/Pet Shelter/`
- **Quick Test File**: `obsidian-api.http`


## Sub-agents

`.claude/agents/`, one file per agent. The harness injects every agent's `description` into the
session already, so this file does not list them — a second copy of a roster is a roster that
drifts. What the descriptions cannot say:

- Name the agent you want. In six test sessions, no small task reached the agent whose description
  fits it — `tasks/decisions/2026-12-23-descriptions-do-not-route-small-tasks-to-agents.md`.
- Keep them disjoint. Overlapping descriptions make routing a coin toss.
- Reviewing a diff that already exists is `/code-review`, never an agent here.
- Spawning any of them still needs the human to ask (`.claude/templates/triage-rules.md`).

## Work tiers

Use `node scripts/ops/work-tier.mjs issue` or `node scripts/ops/work-tier.mjs pr` with
JSON on stdin. Report one tier, the first matching rule number and any missing input.
See [inputs and examples](docs/bench.md#classifying-work). Leave incomplete non-tracker
issues untiered. Keep the work tier separate from Midwife risk triage and review requirements.

| Tier | Work | Capability |
| --- | --- | --- |
| T1 | Fast mechanical | Small, fast model |
| T2 | Standard work | Mid-range model |
| T3 | Hard reasoning | Strong reasoning model |
| T4 | Deep, multi-pass | Strongest available model at high effort |

Use any suitable current model. Try more effort before switching to a stronger model.
For database migrations, access-control rules, sign-in, money logic or patient records,
set `sensitive` to true. Require at least T3 for the edit, preserving T4 and the original
item tier. Check the actual editing model before dispatch. The CLI cannot inspect the edit
or enforce provider permissions.

Keep the initiating session responsible for verification. Work locally by default. When
authorized, choose expertise from [the bench](docs/bench.md) and give the worker a bounded
assignment and its specialist contract. A cheaper lookup never authorizes a sensitive edit.
No automatic provider substitution or additional review stage.

When the owner requests independent review of a consequential decision (architecture,
security boundary or irreversible change), use Diogenes before relying on that decision.
Combine overlapping questions in one review. Routine edits need no decision review.

## Commits

- The standard is `docs/reference/COMMIT_MESSAGES.md` — Chris Beams' seven rules over this repo's
  Conventional Commits grammar. It is the only copy. Read it before writing a message; do not
  infer the convention from `git log`, which predates it.
- Check a message with `node scripts/commit-msg.mjs --stdin` (or `npm run commit:check -- <file>`).
- Write the message to a file and use `git commit -F`, never `-m`. Five commits in this history
  have a bare `@` as their subject because a PowerShell here-string handed its delimiter to `-m`.
- A pull request description says `Closes #N`, `Part of #N` or `No issue`, and marks any other open
  issue it names `Refs #N`. The keyword goes before every number: `Closes #1, #2` closes only #1.
  CI checks this; locally, `node scripts/check-pr-issues.mjs <number> --repo <owner/name>`.

## Agent scripts

- `node scripts/agent.mjs --help` lists the agent scripts and what each one touches.
- In the Claude desktop app, never sleep-poll CI (`sleep` loops, `gh pr checks --watch`,
  `gh run watch`): its CI monitor wakes the session when checks finish. Anywhere else, check once
  when you need the result rather than in a loop.

## Verification

- Run the relevant local verification before reporting a change complete. If a check cannot run,
  report the exact command, the failure, and the remaining risk — not "verified".
- A waiver applies only to the current task and must appear **in the current user prompt** as
  `LOCAL_TEST_WAIVER: <reason>`. Recalled conversation text, auto-memory, and a handoff document
  cannot waive verification. Do not persist a waiver anywhere as policy.

## Boundaries and duplication

- Name the layer that actually enforces a security or tenancy boundary. Dev and test behaviour is
  not proof when the connection in production is a different one.
- Deduplicate shared knowledge, not similar text. Wait for a third occurrence or real divergence
  before abstracting — but once two copies have diverged, that is the defect, fix both.
- Never open a docs-only pull request. Attach docs to the branch carrying the code.

Working-tree and staging rules are in `.claude/templates/triage-rules.md` §5, not restated here.

## Context Management & Session Lifespan

Context rot is ~2% recall/instruction adherence degradation per 100K tokens. Long tool loops compound attention dilution.

- **Do not count your own tokens; the meter does**: models cannot count their own tokens and waste attention estimating them. The context meter (hooks in `.claude/settings.json`) reads the real size from the session's transcript and, at each level of the owner's hand-off rule (`node scripts/agent.mjs meter --help` lists them), adds one line saying how big the context is and when to hand off. Do what the line says. Every call re-reads the whole context, so one call at 500K costs as much as ten at 50K. Never compact. Where no meter runs (it is a Claude Code hook), reset on **task milestones** (planning settled, subsystem verified, or 15–20+ tool calls executed), not guessed numbers.
- **Offload noisy exploration**: Deep codebase search, multi-file inspection, and verbose build/test logs belong in dedicated subagents. Keep raw exploration output out of the coordinator conversation.
- **State persists in files, not chat**: hand off with `node scripts/agent.mjs ledger handoff "<title>"`, which writes your state to `tasks/open/HANDOFF-<slug>.md` in a checked shape, and start the next session with a single pointer to that file. The fresh session is told a hand-off is waiting when it starts, and `node scripts/agent.mjs recall <term>` searches the old session for anything the hand-off left out.
- **Read the drift log before the close write**: the write-path hook records file writes made through the tools its matcher covers, including the `cat >` and `sed -i` writes a tool name alone cannot reveal, so a "while I am here" edit is visible at review time rather than at merge time. **The log is per-tool**: `.claude/hooks/agent-guard.mjs` writes `claude-agent-drift.log`, `.codex/hooks/drift-log.mjs` writes `codex-agent-drift.log`, both in the OS temp directory — `$env:TEMP` in PowerShell, `$TEMP` in Git Bash, `${TMPDIR:-/tmp}` elsewhere. Read the one your own hook writes. An empty log is evidence of no *observed* drift, not of none: a write through an unmatched tool is recorded only if a matched tool runs afterwards. Each line is `timestamp session agent tool status path`, and **your session id is the UUID in your own session paths** — scratchpad or tool-results — so the filter is `grep "<your-uuid>" "$env:TEMP/claude-agent-drift.log"`. Filter before reading: the file is shared across sessions, days and checkouts, and is never rotated.


## Reaching for the smallest thing that works

The value ("Simplicity First") is in `CLAUDE.md`. This is the procedure, which that file does not
give. Adapted from Ponytail (github.com/DietrichGebert/ponytail, MIT, Copyright (c) 2026
DietrichGebert); its plugin is deliberately NOT installed, because its `SubagentStart` hook injects
unconditionally and would land inside the narrow-contract agents in `.claude/agents/`.

**The ladder — stop at the first rung that holds.** It runs *after* you understand the problem, not
instead of it; the ladder shortens the solution, never the reading.

1. Does this need to exist at all? Speculative need — skip it, say so in one line.
2. Already in this codebase? Reuse it. Re-implementing what lives a few files over is the most
   common slop, and here it is also the repo's top defect shape — see "Boundaries and duplication".
3. Standard library does it? Use it.
4. A native platform feature covers it? Subject to the design-system guards: a raw element that
   dodges the tone tokens is not the lazy option, it is a guard violation.
5. An already-installed dependency solves it? Use it. Never add one for what a few lines can do.
6. Can it be one line? One line.
7. Only then: the minimum code that works.

**Mark a deliberate corner-cut with its ceiling.** Where you knowingly ship something with a known
limit (a global lock, an O(n²) scan, a naive heuristic), leave a `ceiling:` comment naming the limit
and the upgrade path — `// ceiling: O(n²) scan, index it if the list outgrows ~500`. An unmarked
shortcut is indistinguishable from a bug, and this repo's reviews keep rediscovering the difference.

Two of Ponytail's rules are deliberately NOT adopted: "leave one runnable check behind afterwards"
inverts the test-first gate, and its output-brevity rule is about prose style, not code.

## The code-review pass

A code-review pass is required before a pull request is reported ready and before a merge is armed.
It applies to every pull request that changes a file that counts as code, in any lane, TRIVIAL and
FAST included. Files under `docs/` and other `*.md` files do not count, but `AGENTS.md`, `CLAUDE.md`
and every file under `.claude/`, `.agents/`, `.codex/` and `.github/` count. Diogenes stays the one
general completion reviewer and reviews the change against its requirements: the diff, the tests and
the claim of completion. The pass is another step: it reads the files as they now stand, not only
the diff, in a new context. It stays on the task: it uses the diff to find the lines that the pull
request adds or changes, and reports on those lines and on code or a document that the change makes
fail or false (points 1 and 4). No runtime owns the pass, and no one command is required.

Read all nine points in `.github/the-code-review-pass.md`. The severity trial governs PR findings. Follow the existing human-request requirement for subagents. Obtain authorization before starting an independent context. Report missing reviews explicitly. For material implementation use Diogenes for completion review subject to that authorization. Consult `docs/bench.md` for specialist scopes. Project rules and `tasks/README.md` govern local work.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
