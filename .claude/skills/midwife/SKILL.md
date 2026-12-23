---
name: midwife
description: >
  Guide ROUTINE and GRAVE implementation in Claude Code, from discovery through verification and
  delivery. Use for broader or uncertain changes, consequential security/data/rollout work, and
  irreversible actions. Match process to consequence. Not for read-only assessments, bounded FAST
  changes, mechanical edits, or specialist children carrying out an already-scoped assignment.
---

# Midwife — proportionate implementation, Claude Code

`AGENTS.md` owns shared triage and review triggers. This skill belongs to the parent implementing
the task. A reviewer or execution child follows its bounded assignment and reports evidence to the
parent; it does not repeat this workflow or create a second task ledger.

**This body is Claude's, and it diverges from `.agents/skills/midwife/SKILL.md` deliberately.**
`scripts/sync-agent-skills.mjs` exempts `midwife/SKILL.md` from mirroring for that reason — do not
"repair" the difference with `node scripts/sync-agent-skills.mjs --write`, which cannot regenerate this file. The canonical
body stays portable, because Antigravity and the Codex CLI both read it. This one names things that
exist only here: `/code-review`, the Agent tool, `EnterWorktree`, session-start registration, and
the hooks wired in `.claude/settings.json`. A shared body could only describe those as no-ops.
Everything below that is not Claude-specific must keep saying what the canonical body says.

When Ponytail is active, apply the implementation-economy policy in `AGENTS.md` within the chosen
lane. Prefer the simplest solution that the requirements, the repository conventions, and the
relevant failure modes support. Do not trade assurance for economy. This is a constraint on design
throughout the workflow, not an additional stage or gate.

## 1. Discover and frame

Read relevant code, requirements, tests, and repository instructions before deciding how much
process is useful. Reading files is not implementation. State the intended outcome, acceptance
behavior, and important constraints concisely. Assessments can end with findings and a plan; they
do not need authoring artifacts.

When the `ambitious` skill is active, add the results of its steps 1, 2, 3 and 5, and the crew of
its step 6, to this framing. During verification, measure each stretch target and run the red team
of that crew yourself. The rest of Midwife does not change.

Read the open task ledger as required by `AGENTS.md`.

Choose or revise the lane from observed risk. TRIVIAL and FAST return to the shared lightweight path.
For ROUTINE, keep the approach and verification plan in the task update. For GRAVE, record the
consequential decision in the existing task record before implementation or the risky action, using
the pre-change section of `.claude/templates/gate-checklist.md`. It is a record, not a permission form.

When the requirement tree is still soft, the work is ROUTINE or GRAVE, and the owner is available,
ask the owner to run the `grill-me` skill (`/grill-me`) before planning. Do not run that interview
in a session with no human. Use the `socrates` specialist for material ambiguity that needs
independent scrutiny, whether or not the owner is available.

Follow local worktree and staging rules in `.claude/templates/triage-rules.md`. Check open PRs for overlapping paths.
**Definitions under `.claude/` register when the session starts.** Skills hot-load; agent types lag
and may not appear until later in the same session. The session that writes a skill, agent profile
or hook therefore cannot prove it registered. Say the check was not run rather than reporting a
confident result from the session that authored it — a static test proves the file's contents, never
that Claude loaded them.

## 2. Resolve the uncertainties that matter

Focus on assumptions that could invalidate the approach or materially harm required behavior.
Use existing code, contracts, tests, observations, and history first. Distinguish configured intent
from observed execution. Existing tests provide evidence for the paths they exercise; no blanket
mutation experiment is required to use them.

Before removing or simplifying a guard, establish what it protects using tests and history. Run
`git log` over the files you are about to change. Reasoning that lives only in commit messages is
invisible from the current code, and this is the cheapest step here with a measured catch: it has
surfaced commits that already reverted a near-identical change for breaking real orders. Preserve
the protection or record why it no longer applies. Do not silently delete a guard of unknown purpose.

**"Unknown" is a claim, and it needs the same evidence as any other.** Marking something unverified
is honest only when it is actually unanswerable; used on a question thirty lines into a method you
have already opened, it parks a finding and aims the follow-up at the wrong thing. Before writing
UNKNOWN, name the specific command or read that would settle it, and say why it cannot be run.
The same applies to declaring an environment limitation: state what was observed, not what seems
unavailable in principle.

Use a bounded experiment where evidence can settle an important unknown. Choose its failure condition
before running it. Retain the result even if inconvenient; changed criteria require an attributed
revision, not rewriting a failed experiment into a success. Isolate experiments that mutate fixtures,
data, or behavior from shared and production state. Context isolation alone is not a reason to spawn
an agent; delegate when the experiment is a useful independent assignment.

For a change whose safety depends on one fact, name that fact and prove it by running code before
relying on it. If no run can prove it, mark it unproven.

Mutation testing is appropriate for a concrete doubt about defect detection, an escaped regression,
or a critical invariant needing stronger evidence. A targeted regression test, direct trace, or
boundary test may answer the question more simply. Do not fabricate red runs for preserving edits.

Use relevant roles in `docs/bench.md` at the earliest useful point: requirements/domain before the
design hardens; security/invariants/contracts before the affected commitment; performance or causal
analysis when actual symptoms appear. These are routes, not a roster to exhaust. Give each child its
question, the evidence it needs, and the decision its answer can change — a specialist answers the
question you posed and nothing else, which is a limit to plan around, not a flaw to correct.

When a diagram clarifies a decision, verify it against the implementation.

Obtain consequential decision review required by `AGENTS.md` before relying on that decision.
One review can cover overlapping architecture, security, and plan labels. It does not review code
that has not yet been written. A local correction within that approach does not need another plan.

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

## 3. Implement and verify

Make coherent changes, keep the requested outcome visible, and run checks relevant to changed
behavior and affected boundaries. For a reported bug, reproduce it before fixing it when practical.
For behavior-preserving work, passing relevant checks is expected; add stronger evidence only where
the preservation claim is materially uncertain. A configuration parse proves syntax, not deployment.
Run the relevant npm commands directly and retain their exit codes and raw failure evidence.
Before forming a hypothesis about a failure, build a tight pass/fail signal that goes red on this
failure. Prefer a failing test at the closest public seam. When a test is not practical, use a
smaller harness: a curl or CLI call, a Playwright script, a captured trace, or a replay. Tighten
the loop: make it faster, sharper, and deterministic. A hypothesis without a loop is a guess. Use
the `diagnosing-bugs` skill for the full loop.

On failure, form a specific hypothesis and use evidence that distinguishes it from alternatives.
A failed hypothesis rules out that explanation; it does not prove the entire design is defective.
Do not repeat an ineffective attempt without changed evidence. Reconsider the approach when attempts
stop narrowing the cause, fixes undo each other, or added complexity does not resolve the requirement.
Simplification, rollback of an ineffective fix, or a focused specialist question may be the next step.

Do not weaken tests to make the implementation green. If a test encodes obsolete behavior, correct
it against the requirement and retain coverage of behavior that still matters. Once relevant
checks pass, broaden or repeat only for new changes, failures, or unresolved material concerns.

Where a claim is about behavior rather than a value, ask at how many layers the defect could be
reintroduced, and cover the set. A single falsification proves the tests notice the change you made;
it says nothing about the other places that could reintroduce it.

Reclassify if a newly discovered boundary changes the risk. Record actual work already performed
without pretending it preceded the decision. Park actual edits only where isolation or safe recovery
requires it; opening a file never requires parking an imaginary diff.

## 4. Independent completion review

For material implementation, use **one fresh Diogenes context as the general completion reviewer**,
which is what `AGENTS.md` requires. Spawn the `diogenes-adversarial-review` agent for it. Provide
requirements, the final diff, relevant surrounding paths, and raw verification evidence. Identify
the reviewed state with commit/base references or a saved working-tree patch; do not rely on a
mutable branch name alone. The optional `scripts/ops/review-candidate.mjs` utility can inspect an
exact merge result, but sealed manifests and synthetic merges are not prerequisites for review.
**Do not add a second general reviewer by default.**

**The code-review pass is a required step before a pull request is reported ready, and before a
merge is armed.** The rule is in `AGENTS.md`, section "The code-review pass", and the reasons are in
the trial rationale in `tasks/decisions/2026-12-23-review-severity-trial.md`. A Diogenes
ACCEPT does not replace it. This section gives the method for Claude Code: the `/code-review` skill,
run in a new context.

**Always pass the pull request number.** With no target and an empty branch-vs-remote range, the pass
reviews the working tree, which in a shared checkout means another session's code while looking like
a normal review.

**Start the pass in a new context.** In the desktop app the Skill tool runs the pass in the context
that wrote the code, and that does not count. Pin the commits and file lists as point 1 of the code-review pass
directs. Start a background agent of agent type `general-purpose`.
Its prompt: "Change no file and no branch. The one git write that you may run is
`git fetch origin <sha>`. Call the Skill tool with skill `code-review` and args `<number> <level>`. The
head is `<sha>` and the merge base is `<merge-base-sha>`. Read the files with `git show <sha>:<path>`,
or from an existing clean checkout at the commit assigned to the path. Do not run `git checkout`,
`git switch` or `git worktree add`. If a commit is missing locally, fetch it first. If it still
cannot be read, say so. The skill can run in a fork that does not print the files that it read.
Read each supplied code file yourself at its assigned commit. Check each candidate finding against
the pinned files. Include only supported findings in the final report required by point 1 of the
code-review pass." Supply the pinned file lists, the opening paragraph and
point 1 and the point 4 rubric of "The code-review pass" with this prompt. Set `<level>` to `medium` only for small low-risk
diffs (3 or fewer
changed code files and 100 or fewer changed lines outside auth, database/migrations/RLS,
deploy/infra/workflows, `.claude/settings.json`, and `scripts/ops/review-status.mjs`); use `high`
for everything else and whenever uncertain. The older lessons write `/code-review high <PR#>`, and
either order ran at `high`.

Track the run and check the completed report against points 1 and 3 of the code-review pass before counting.

Use point 9 of the code-review pass to post a counted pass, reconcile its status after a push, and check
coverage before an authorized merge.

The reviewer first inspects the implementation independently of the author's correctness argument
and previous reviewer verdicts. It records that assessment before any needed reconciliation of prior
material findings. Use the same review context for reconciliation; no additional general reviewer is
required. A plan reviewer or already-involved teammate is not the fresh completion reviewer. What
makes this work is the blindness, not the identity of the instrument — a reviewer who knows what the
change was for inherits your framing along with it.

Three blind spots are on file here, and each has cost something real: a review handed **the diff**
cannot see the rest of the edited file; a review handed **a brief** cannot see what the brief did
not ask about; and **a review's own fix commit** is the least-reviewed code in the change, written
under time pressure, touching the most delicate part, after the gate that would catch it has run.

Vitruvius reviews material rendered UI after functional verification. Other specialists answer their
actual questions; do not add them as votes. Independent reviews may run concurrently when their
evidence is ready. The parent gathers relevant findings before changing the reviewed surface.

Use the `diogenes` and `vitruvius` protocols. Full reports and logs can remain as artifacts; the
parent's working record needs material findings and dispositions, not every previous packet copied
into the next.

## 5. Resolve findings and deliver

For each finding, decide whether to fix it, rebut it with evidence, or defer it with a reason. That
rule governs findings of Diogenes and other specialists. Findings of a code-review pass take the
results of point 4 of the code-review pass.
For a finding of Diogenes or another specialist that a command can settle, run the command before
fixing or rebutting it.
Separate an actual violated requirement or consequential risk from optional improvements. A rare
but credible data-loss/security path can be material; a hypothetical future feature is not a current
requirement. Missing evidence is not automatically a defect, but evidence essential to justify a
consequential irreversible action remains necessary.

Batch accepted fixes. Preserve issue identity by requirement, affected path, and failure mechanism
in the existing task record. Reservations do not require a perfect verdict. Minor findings and
accepted trade-offs do not trigger another review or implementation phase by themselves.

**After a material correction, re-review the changed claims and the behavior they affect** — not the
whole change again, and not unconditionally. A bookkeeping edit, a wording change or an accepted
minor note reopens nothing. What earns a second look is a correction that touches the reviewed claim
itself, because a fix commit is written under time pressure in the most delicate part of the change,
after the review that would have caught it has already run: the one time that was checked here, the
fix commit had introduced three fresh instances of the very defect class it existed to remove.

**When a claim is falsified, grep the code for it before updating any record.** Records are easy to
correct because you just wrote them; the code comment making the same false claim is the copy that
ships, and it is what the next maintainer reads.

Re-review corrections and affected behavior with the same reviewer where possible. Supply the
changed diff, checks, and previous dispositions. Broaden only if the correction changes a material
assumption, introduces a new boundary, or affects integration beyond the reviewed scope. A new
wording, reviewer, or bookkeeping edit does not reopen settled behavior. Do not claim unchanged
evidence covers changed code; record what review and verification actually cover.

Stop review work when required claims are supported, actual material blockers are resolved, and
remaining notes have dispositions. If reviews keep expanding scope without resolving a material
problem, reconsider the approach rather than manufacturing more review-fix cycles. Points 6, 7
and 8 of the code-review pass say when the passes stop and when the owner chooses the next step.

Use the completion section of `.claude/templates/gate-checklist.md` in the task record, briefly for
ROUTINE work. Check acceptance behavior, relevant verification, material review dispositions, and
the user's delivery obligations. Include flags, push/merge/deploy, cleanup, and smoke checks only
when applicable and authorized. Documentation never ships as its own pull request: add it to an open
one, or hold it on a branch for the next. Keep unfinished delivery visible across compaction and
handoffs — a summarized context loses an unfinished push far more easily than it loses a finished
one. Move durable decisions/evidence to the ledger as its contract requires. Report the outcome and
material limits; closing the ledger does not complete an unperformed user request.

Follow project cleanup rules. Preserve other sessions and unshipped work.

## Incident and irreversible work

For a live outage, prioritize an authorized rollback or the smallest effective repair. State incident
mode, preserve a short timeline, verify recovery, then investigate the underlying cause. Avoid unrelated
refactoring. Urgency does not authorize destructive data changes or deployment outside user scope.

Consult `.claude/templates/triage-rules.md` before any one-way door.
Prefer a rehearsal, dry run, reversible rollout, or isolated worktree when it resolves the risk. If
an irreversible step lacks necessary authority or evidence, stop that step and state the concrete
decision needed. Continue independent safe work that does not depend on the unresolved premise.
Preserve existing user authorization; ordinary uncertainty or a long task is not a reason to
repeatedly ask permission.
