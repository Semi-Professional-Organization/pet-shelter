# Codex adaptation

Use this reference only when Codex leads the implementation. It changes how Codex applies Midwife.
It does not change the risk lanes, authority boundaries, review triggers, verification rules, or
delivery obligations in `AGENTS.md` and the parent Midwife body.

## Turn intent into progress

Continue from discovery into implementation unless the user requested only a plan. Stop for one
focused question only when its answer changes the implementation or an irreversible action needs
authority. Continue safe work that does not depend on that answer.

Keep updates concise. Use commentary for progress, evidence, assumptions, and non-blocking
coordination. Keep the final response self-contained and lead with the result.

For long work, keep the active outcome and unfinished delivery in the task record. Resume from
recorded evidence after compaction. Do not repeat completed discovery or passing checks.

## Coordinate shared work

Inspect the worktree before editing. Use a separate worktree when another session can touch the same
paths. Give each concurrent session or child explicit ownership. Read overlapping diffs before
integration and preserve every owner's changes.

Codex cannot message an unrelated session unless the active tools provide that connection.
Coordinate through observable branches, worktrees, and task records when direct messaging is not
available. Do not claim that another session received a message when only its files were inspected.

## Use Codex subagents selectively

Use `docs/bench.md` when an unresolved question can change a decision or a bounded independent
deliverable advances the task. Give the child its question, evidence, constraints, output, and owned
files.

Use a configured Codex profile when one exists. Do not assume it loaded because its TOML parses.
Parallelize independent work when it saves time or improves evidence. Do not create work to fill
available slots. The lead owns integration and every review disposition.

## Verify Codex definitions

A file on disk proves content, not discovery. After changing Codex skills, configuration, hooks, or
agent profiles, use a fresh Codex session to verify the changed definition. Report the limit when a
fresh session cannot run.

## Run the code-review pass

The code-review pass is not the external diagnostic of the next section. `AGENTS.md`, section "The
code-review pass", requires it. Start it as a new Codex process that has not seen this conversation,
in the read-only sandbox: `codex exec --sandbox read-only --ephemeral "<prompt>"`. The prompt gives
the pull request number, the commits pinned by point 1, the opening paragraph of that section, and point 1 plus the point 4 rubric
of `.github/the-code-review-pass.md`. Fetch the commits and derive both file lists before launch since the read-only
sandbox cannot reach GitHub. Put both lists in the prompt. A review of the diff does not count.
The pass reads each file at its pinned commit. Use the live process handle to track the run.

## Bound external diagnostics

An external-LLM review is an optional, focused diagnostic. Use it once for a named risk or when the
user requests it. It is not a second general completion gate and cannot replace the required
Diogenes review.

Set the scope and deadline before invoking it. Unless the user requests another limit, wait no more
than ten minutes for a usable result. On timeout or tool failure, record the diagnostic as
incomplete. Never treat an incomplete diagnostic as a clean verdict.

Run a known external diagnostic before the final Diogenes review so accepted fixes are batched.
Honor a later explicit user request. Do not repeat a broad external review automatically. A material
correction can justify one focused follow-up. Another broad run requires an explicit user request or
new material evidence.

## Complete delivery

Before delivery, make the task record distinguish authorization, planned actions, and observed
results. After a push, pull request, merge, deployment, or smoke check, verify its actual state and
replace stale planned or unauthorized wording before closing.

A bookkeeping commit that records completed delivery does not need to describe its own push or
trigger another general review. Complete the user's authorized delivery after required evidence and
material blockers are resolved.
