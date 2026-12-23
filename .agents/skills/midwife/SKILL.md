---
name: midwife
description: >
  Guide ROUTINE and GRAVE implementation from discovery through verification and delivery.
  Use for broader or uncertain changes, consequential security/data/rollout work, and irreversible
  actions. Match process to consequence. Not for read-only assessments, bounded FAST changes,
  mechanical edits, or specialist children carrying out an already-scoped assignment.
---

# Midwife: proportionate implementation

`AGENTS.md` owns shared triage and review triggers. Midwife helps the implementing parent apply
that policy. Reviewers and execution children complete their bounded assignments and report evidence.
They do not repeat this workflow or create another task record.

This entry point serves more than one runtime. When running in Codex, read
[`references/codex.md`](references/codex.md) completely and apply its mechanics with this body.
In Antigravity or an unknown runtime, use this body alone. `AGENTS.md` wins over a runtime
adaptation.

When Ponytail is active, apply the implementation-economy policy in `AGENTS.md` within the chosen
lane. Prefer the simplest solution that the requirements, the repository conventions, and the
relevant failure modes support. Do not trade assurance for economy. This is a constraint on design
throughout the workflow, not an additional stage or gate.

## Frame the work

Read the relevant code, requirements, tests, and repository instructions.
Reading files is not implementation. State the outcome, acceptance behavior, and important
constraints.

When the `ambitious` skill is active, add the results of its steps 1, 2, 3 and 5, and the crew of
its step 6, to this framing. During verification, measure each stretch target and run the red team
of that crew yourself. The rest of Midwife does not change.

Choose the lane from observed risk. TRIVIAL and FAST return to the shared lightweight path. For
ROUTINE work, record the approach and verification plan. For GRAVE work, record the consequential
decision before implementation or the risky action. Use the repository gate checklist when it is
applicable.

When the requirement tree is still soft, the work is ROUTINE or GRAVE, and the owner is available,
ask the owner to run the `grill-me` skill before planning. Do not run that interview in a session
with no human. Use the `socrates-requirements` specialist for material ambiguity that needs independent
scrutiny, whether or not the owner is available.

Use `tasks/README.md` and search only relevant entries. Do not read the whole ledger or run
unrelated triggers. Current repository evidence outranks a previous conclusion. Before editing
shared policy or another high-collision path, inspect open pull requests that can already own it.

## Resolve decisive uncertainty

Use code, contracts, tests, observations, and history before inference. Distinguish configured
intent from observed execution. Existing tests prove only the paths they exercise.

Before removing or simplifying a guard, establish what it protects. Run `git log` over the files you
are about to change: reasoning that lives only in commit messages is invisible from current code, and
a prior commit may already have reverted a near-identical change. Preserve that protection or record
why it no longer applies. Do not delete a guard of unknown purpose.

"Unknown" is a claim needing the same evidence as any other. Before writing UNKNOWN, name the command
or read that would settle it and say why it cannot be run. State what was observed rather than what
seems unavailable.

Use a bounded experiment when evidence can settle an important unknown. Define its failure condition
before running it. Preserve an inconvenient result instead of changing the success rule afterward.
Isolate experiments that change fixtures, data, or behavior from shared and production state.

For a change whose safety depends on one fact, name that fact and prove it by running code before
relying on it. If no run can prove it, mark it unproven.

Mutation testing is appropriate for a concrete doubt about defect detection, an escaped regression,
or a critical invariant. Prefer a smaller regression or boundary test when it answers the same
question.

When a diagram clarifies a decision, verify it against the implementation.

Use a specialist when an unresolved question can change a decision or a bounded independent
deliverable advances the task. Obtain the consequential decision review required by `AGENTS.md`
before relying on that decision. One review can cover overlapping triggers.

### Existing code that the change builds on

Debt in existing code often compiles and passes its tests. Before you build on existing code, check
the files that you will change:

- For route changes run `npm run api:check` and check authorization at the enforcing boundary.
- Look for the four faults that no compiler finds:
  1. A display fallback (`x ?? estimate`) that fills an editable form control. The next save
     writes the estimate to the record.
  2. Two mappers or projections for one DTO, where one sets a field and the other omits it.
  3. Shared query code that reads `a request-only tenant identifier`. It returns nothing for a background
     caller.
  4. A second copy of money logic (total, tax, discount) instead of a call to the shared helper.
- Fix such a fault in its own commit, before the requested change, with no change to behavior. A
  cleanup that changes output is a defect. List a fault that needs a product decision, a migration
  or a deploy step under "Proposed issues", and do not fix it in this change.

A request to clean up or harden an area, with no other change, runs these checks over that area.

Vitest does not type-check. Run `npm run typecheck` for TypeScript changes and flag vacuous assertions.

## Implement and verify

Make coherent changes and run checks that can detect plausible defects in the changed behavior.
Do not weaken tests to make the implementation pass. Correct an obsolete test against the current
requirement while preserving coverage that still matters.

Before forming a hypothesis about a failure, build a tight pass/fail signal that goes red on this
failure. Prefer a failing test at the closest public seam. When a test is not practical, use a
smaller harness: a curl or CLI call, a Playwright script, a captured trace, or a replay. Tighten
the loop: make it faster, sharper, and deterministic. A hypothesis without a loop is a guess. Use
the `diagnosing-bugs` skill for the full loop.

On failure, form a specific hypothesis and run a check that distinguishes it from alternatives.
A failed hypothesis narrows the cause. It does not prove the entire design is defective. Change
approach when attempts stop producing evidence or added complexity does not solve the requirement.

Where a claim is about behavior rather than a value, ask at how many layers the defect could be
reintroduced and cover the set. A single falsification proves the tests notice the change you made,
not that other paths could not reintroduce it.

Commit before dispatching any sub-run that may restore files. A `git checkout --` inside a review
sub-run has erased uncommitted work here; committing first makes that recoverable.

Reclassify when discovery changes the risk. Once relevant checks pass, repeat or broaden them only
for changed behavior, failure, or a remaining material concern.

## Review and deliver

For material implementation, use one fresh Diogenes context as the general completion reviewer.
Spawn the `diogenes-adversarial-review` agent for it. Give it the requirements, identified final
diff, relevant surrounding files, and raw verification evidence. It reviews independently before
reconciling earlier material findings.

The code-review pass is a separate step from the Diogenes review. `AGENTS.md`, section "The
code-review pass", and its points in `.github/the-code-review-pass.md` hold its rule and the
contract of its report. This body gives only how to start
the new read-only context. Give it the pull request number, the commits and file lists pinned by
point 1, the opening paragraph of that section, and point 1 and the point 4 rubric of the points file. Give it no account of the change. In
Antigravity, start a new subagent (`research` or `self`) that has not seen this conversation, and
tell it to change no file and no branch. In Codex, use the method in `references/codex.md`. When the report comes back, check
it against points 1 and 3 of the points file before you count it.

Use point 9 of the code-review pass to post a counted pass, reconcile its status after a push, and check
coverage before an authorized merge.

Three review blind spots are on file: a review handed the diff cannot see the rest of the edited
file; a review handed a brief cannot see what the brief did not ask about; and a review's own fix
commit is the least-reviewed code in the change, written after the gate that would catch it has run.

Resolve each finding of Diogenes or another specialist by fixing it, rebutting it with evidence, or
deferring it with a reason. Findings of a code-review pass take the results of point 4 of the code-review pass.
Re-review a material correction and the behavior it affects. Do not reopen the full review for a
minor note, wording change, or bookkeeping edit. Stop when required claims are supported and actual
material blockers are resolved.

For a finding of Diogenes or another specialist that a command can settle, run the command before
fixing or rebutting it.

When a claim is falsified, grep the code for it before updating any record. The record is easy to
correct because you just wrote it; the code comment repeating the same false claim is the copy that
ships and the one the next maintainer reads.

Before reporting completion, record actual authorized delivery performed and unfinished authorized
delivery. Check applicable flags, push/merge/deploy, cleanup, and smoke checks. Do not replace a
push, pull request, merge, deployment, or smoke check with a status summary or ledger update.

For an incident, prioritize an authorized rollback or the smallest effective repair. Verify
recovery before expanding the investigation. If an irreversible step lacks necessary authority or evidence,
stop that step and state the decision needed. Continue safe work that does not depend on it.
