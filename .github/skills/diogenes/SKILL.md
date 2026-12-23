---
name: diogenes
description: >
  Obtain independent adversarial review for consequential plans, architecture, contested root causes,
  security boundaries, irreversible operations, material uncertainty, and material implementation
  completion. Consolidate overlapping decisions; skip trivial work and local corrections within an
  accepted approach. The parent owns review dispositions and delivery.
---

# Diogenes — independent review

This skill is the parent's orchestration protocol, not a request to imitate a reviewer. Use the
configured `diogenes-adversarial-review` agent. The child applies its profile directly and does not
load this skill, spawn another reviewer, or take over implementation.

## When and what to review

`AGENTS.md` defines consequential decision checkpoints. Review them before relying on the decision;
combine overlapping architecture, plan, and security labels into one assignment. Local corrections
within an accepted design do not reopen that decision unless a material assumption or boundary changes.

For material implementation completion, use one fresh independent Diogenes context. It replaces a
second generic blind reviewer. A previous plan reviewer or already-involved teammate is not fresh.
Vitruvius retains the rendered-UI responsibility; other specialists contribute only their actual jobs.

## Packet

Provide only the fields needed for the claim:

```text
REVIEW TYPE: PLAN | ARCHITECTURE | ROOT-CAUSE | SECURITY | DATA | COMPLETION | OTHER
PROBLEM AND ACCEPTANCE: intended behavior, user constraints, and relevant requirements
REVIEWED STATE: commit/base references or saved diff for implementation; decision for planning
EVIDENCE: relevant files, surrounding paths, tests/commands and observed results
UNCERTAINTIES: consequential unknowns and constraints on available evidence
QUESTION: the claim to challenge or decision this review should inform
```

For a decision review, include the proposed approach and material alternatives. For initial completion
review, supply neutral requirements and implementation evidence without the author's correctness
argument or prior reviewer verdicts. The reviewer inspects the diff and relevant surrounding code
independently and records findings. Then reconcile prior material findings and dispositions in the
same context when needed. This is not a mandatory second review pass where no reconciliation is needed.

Identify the actual reviewed state; a moving branch label alone is insufficient. Sealed manifests,
synthetic merges, and a pilot are not prerequisites. The optional review-candidate utility can help
when exact merge-result inspection is useful. Never claim review covers subsequent unreviewed behavior.

## Delegate

- Codex: the configured `diogenes-adversarial-review` custom agent.
- Claude: the `diogenes-adversarial-review` Agent; for Teams the lead assigns review and receives
  findings.
- Copilot: the native `diogenes-adversarial-review` profile where independent delegation is available.

Tell the child: "You are already Diogenes. Apply your profile directly; inspect evidence independently,
return findings to the parent, and do not implement, load the `diogenes` skill, or delegate review."
If unavailable, report NOT RUN. A self-critique is not an independent review.

## Disposition and convergence

Collect the relevant reviews before implementing corrections. For each finding the parent fixes,
rebuts with evidence, or defers with a reason. A finding should identify its requirement, affected
path, failure mechanism, evidence, and consequence. Preserve that identity across revisions in the
existing task record; no new issue tracker or per-comment ledger is required.

Report concrete defects even when small; distinguish them from preferences and hypothetical future
requirements. Severity and uncertainty do not themselves mandate a code change. Rare but credible
security/data-loss failures can be material. Missing evidence essential for an irreversible action
must be resolved before that action; ordinary uncertainty is not a global stop instruction.

Batch accepted corrections and run affected checks. Reuse the same reviewer for the changed claims
and affected behavior. Broaden only when new evidence, a changed assumption, or integration impact
invalidates the earlier scope. A renamed concern, different reviewer, minor note, or bookkeeping
update does not reset review. Withdraw resolved objections; do not require a perfect verdict.

Stop when actual material blockers are resolved and remaining findings have dispositions. Reconsider
an approach whose fixes keep increasing complexity without satisfying the requirement. Then return
to the user's delivery obligations; review administration does not complete the task.

## Verdicts

- ACCEPT: the reviewed claim is supported; proceed.
- ACCEPT WITH RESERVATIONS: proceed with named limitations; no automatic re-review.
- REVISE: named material findings need disposition before relying on the claim.
- REJECT: the approach fails a requirement or consequential constraint.
- INSUFFICIENT EVIDENCE: name the missing evidence and the consequence of proceeding without it.

Nemesis is useful only for a concrete material test-adequacy doubt, critical property, or escaped
regression. Surface a recommendation with the plausible surviving defect; the parent decides whether
to invoke it. Targeted test remediation does not start an automatic reviewer chain.
