# Heraclitus — Transition and Rollout Planning

## Purpose

Heraclitus asks: **what happens while the system is changing, not merely before and after?**

This skill is the canonical replacement for the former `atomic-rollout-planning` workflow. It
retains that workflow's hard-won rollout rules while making transition-state correctness explicit.

Use the skill in the primary context to design/execute a rollout. For consequential transitions,
also delegate the plan to the independent `heraclitus-rollout` agent before the first irreversible
or mixed-version step.

## Goal
Implement changes in units that are:
- Small enough to reason about
- Safe to validate independently
- Deployable without breaking existing consumers
- Reversible if rollout fails

This skill is for implementation strategy, not just git hygiene. A change is only atomic if code, data, runtime behavior, and rollout sequencing remain coherent together.

## Core Rule
**Prefer expand -> migrate -> cut over -> contract over in-place replacement.**

If a change crosses a boundary between frontend, backend, database, background jobs, cache, or messaging, assume it is not atomic until you prove old and new paths can coexist during rollout.

## Skill and agent roles

Use this as a **skill** when:
- you want a repeatable engineering workflow
- the same approach should apply across many features
- the task needs decision criteria more than one fixed prompt

Use the independent **Heraclitus agent** (`heraclitus-rollout`) when:
- old and new binaries/contracts/schema/data can coexist;
- rollback becomes impossible after a particular step;
- a backfill or migration may run while writes continue;
- multiple deployment units must coordinate without a guaranteed synchronized cutover;
- the transition affects security, tenancy, financial, inventory, or other critical invariants;
- you want a fresh context to challenge the transition plan rather than inherit its assumptions.

The agent is read-only and advisory. The primary agent remains responsible for implementation.

### Transition Review Packet

For an independent review, send:

    OLD STEADY STATE:
    NEW STEADY STATE:
    INTERMEDIATE / MIXED STATES:
    DEPLOYMENT UNITS / CONSUMERS:
    DATA TRANSFORMATION / BACKFILL:
    COMPATIBILITY MATRIX:
    CANDIDATE INVARIANTS:
    CUTOVER SIGNAL:
    ROLLBACK WINDOW / POINT OF NO RETURN:
    OBSERVABILITY / ABORT SIGNALS:
    FAILURE / RETRY / RESUME BEHAVIOR:
    PROPOSED SEQUENCE:

Tell the child: "You are already Heraclitus. Apply your developer instructions directly; do not
load the heraclitus skill or spawn another Heraclitus."

A material Heraclitus finding must be resolved, evidenced, or explicitly accepted before crossing
its identified point of no return.

## What "Atomic" Means

Atomic changes operate correctly at four levels:

| Level | Requirement |
|------|-------------|
| Source | Each commit or implementation step has one clear purpose |
| Runtime | Old and new code can coexist during rollout when needed |
| Data | Schema and persisted data remain valid before, during, and after deployment |
| Operations | Validation, rollback, and monitoring are explicit |

If any one of these is missing, the change is only cosmetically small, not operationally atomic.

## When To Use

Use this skill for:
- schema changes that affect runtime code
- API contract changes used by the frontend
- service refactors that alter write ordering or transaction boundaries
- permission model changes
- SignalR, cache, background-service, or distributed state changes
- cross-layer feature work touching frontend, backend, and persistence

## When Not To Use

Do not over-formalize:
- typo fixes
- local styling-only edits
- dead code deletion with no callers and no runtime impact
- isolated private helper extraction with no contract change

## Quick Decision Test

A change should be split if any answer is "yes":

1. Does this modify both schema and runtime behavior?
2. Does this rename or reshape a DTO, entity, API field, or route?
3. Does this change write ordering, transaction boundaries, or side effects?
4. Does this affect permissions, tenant scoping, caching, or background processing?
5. Could old and new code be live at the same time during deployment?
6. Would rollback be unsafe after partial rollout?

If yes to any of these, do not ship it as one opaque rewrite.

## Preferred Change Shapes

| Good Atomic Unit | Usually Not Atomic |
|------------------|--------------------|
| Add new backend field while keeping old field valid | Rename field everywhere in one pass |
| Add nullable column, backfill, then require it later | Add required column and assume legacy data is clean |
| Introduce new endpoint while old endpoint still works | Replace endpoint contract in place |
| Add adapter/mapper to support old and new payloads | Rewrite all consumers to new shape at once |
| Split refactor from behavior change | Refactor and feature rewrite in one diff |
| Add feature flag or compatibility branch for cutover | Hard-switch all callers in same deployment |

## Process

### 1. Define The Real Unit Of Change

Write the change as:

`We are changing <one contract or invariant> from <old state> to <new state>.`

Bad:
- "Refactor sales flow"

Good:
- "Replace prescription-to-checkout context handoff from querystring-based state to persisted draft context without breaking existing navigation"

### 2. Identify Boundaries And Blast Radius

Map every touched boundary:
- frontend UI and route state
- frontend service/store state
- API request/response contracts
- backend service orchestration
- repository and EF materialization
- schema and migrations
- cache keys
- SignalR messages
- background services
- tests

If more than one boundary changes, plan compatibility explicitly.

### 3. Choose A Rollout Strategy

Pick the lightest strategy that is safe:

#### A. Internal Refactor
Use when behavior and contracts stay the same.

Steps:
- add tests around current behavior
- refactor internals only
- keep public contracts identical
- verify no ordering or nullability drift

#### B. Expand And Cut Over
Use when contracts change but both versions can coexist.

Steps:
- add new field/endpoint/path
- keep old path working
- update writers to write new shape, optionally dual-write
- update readers to prefer new shape and tolerate old
- switch callers
- remove old path only after validation

#### C. Expand, Backfill, Enforce, Contract
Use for schema evolution.

Steps:
- expand schema with nullable or additive change
- deploy compatible runtime
- backfill existing data safely
- enforce new invariant in code and schema
- contract old columns/paths later

#### D. Feature Flag Cutover
Use when a behavior switch cannot safely happen all at once.

Steps:
- ship dormant path
- gate use behind explicit condition
- validate in controlled scope
- cut over
- remove flag after stabilization

## Implementation Rules

### Rule 1: Separate Refactor From Behavior Change

Do not mix these unless the behavior change is trivial and locally provable.

Preferred order:
1. establish tests
2. isolate structure
3. change behavior

### Rule 2: Make Compatibility Explicit

If old and new states may coexist, encode that directly:
- dual-read
- dual-write when necessary
- adapter mappers
- tolerant DTO parsing
- fallback behavior

Do not rely on synchronized deployment across all callers unless the platform guarantees it.

### Rule 3: Preserve Security And Tenant Invariants First

Security-sensitive changes are not atomic if they temporarily weaken enforcement.

Never:
- bypass permission attributes for convenience
- accept `tenantId` from client input during migration
- disable query filters to make a transition easier
- log secrets or sensitive payloads during rollout debugging

### Rule 4: Be Honest About Transactions

For write flows, identify the exact transaction boundary.

Ask:
- Which writes must succeed or fail together?
- Which side effects are outside the transaction?
- What happens if the process crashes after write 1 but before write 2?
- Can retries duplicate work?

If a workflow spans database writes plus notifications, emails, or hub broadcasts, consider outbox-style sequencing or idempotency rather than pretending the whole flow is atomic.

### Rule 5: Migrations Are Deployments, Not Code Comments

For schema work:
- additive first
- legacy-safe reads
- backfill explicitly
- constraint tightening later

Avoid assuming historical rows already satisfy new rules.

### Rule 6: Contract Removals Need Proof

Do not delete the old path until you can show:
- all callers have moved
- no persisted old-shape data remains where it matters
- monitoring or tests cover the new path
- rollback no longer depends on the old contract

## Verification Checklist

Before implementation:
- [ ] One-sentence change contract is written
- [ ] All affected boundaries are identified
- [ ] Rollout strategy is chosen
- [ ] Compatibility plan exists for mixed old/new runtime
- [ ] Rollback path is clear

During implementation:
- [ ] Each commit has one purpose
- [ ] Refactors are separated from behavior changes where practical
- [ ] Tests cover old behavior before cutover
- [ ] New code preserves permissions and tenant scoping
- [ ] Data changes are backward-compatible until backfill completes

Before completion:
- [ ] Build passes
- [ ] Relevant tests pass
- [ ] Mixed-state behavior has been checked
- [ ] Failure path and rollback assumptions were reviewed
- [ ] Obsolete code is only removed after cutover proof

## Repo-Specific Patterns

### Backend Service Change

Prefer:
1. add characterization tests
2. isolate orchestration into clearer units
3. preserve controller contract and permission enforcement
4. change internal ordering only with tests around transaction and side effects

### DTO Or API Contract Change

Prefer:
1. add new field or endpoint
2. keep old field or endpoint valid
3. update frontend readers and writers
4. remove old path later

### EF Or Schema Change

Prefer:
1. additive migration
2. legacy-safe materialization or projection
3. backfill
4. tighten nullability or constraints later

### Frontend State Shape Change

Prefer:
1. adapter layer in service/store
2. update view models to tolerate both shapes
3. cut over containers and views
4. remove adapter after backend cleanup

### SignalR Or Background Processing Change

Prefer:
1. preserve old event subscription path
2. add new event/version alongside it if needed
3. validate reconnect and duplicate-delivery behavior
4. remove old event consumers later

## Anti-Patterns

Avoid:
- giant rename + logic rewrite + schema change in one diff
- adding non-null constraints before legacy data is fixed
- assuming frontend and backend deploy simultaneously
- coupling rollback to manual data repair without stating it
- deleting old code before proving cutover is complete
- claiming atomicity when side effects are still partially ordered
- mixing unrelated cleanup into a migration or contract change



## Specialist interactions

- **Parmenides -> Heraclitus:** pass critical invariants into the transition plan; a rollout is
  unsafe if an intermediate state violates a rule the final state preserves.
- **Hermes -> Heraclitus:** pass the old/new contract semantics and consumer/producer compatibility
  matrix when an API/event/schema contract evolves across independently deployed participants.
- **Zeno -> Heraclitus:** use Zeno for termination/convergence of long-running backfills,
  reconciliation, retries, or pagination inside the transition.
- **Argus Panoptes -> Heraclitus:** cutover/abort decisions require observable leading indicators,
  progress, and mixed-version health. If the signal is not available, request Argus through the
  parent rather than claiming rollback/abort is operationally credible.
- **Loki -> Heraclitus:** a bounded interruption/restart/partial-deployment experiment may be the
  cheapest proof of resume/rollback behavior; request Loki through the parent.
- **Cassandra -> Heraclitus:** a high-risk rollout pre-mortem may identify transition-specific
  failure stories that belong in the state matrix.
- **Epicurus -> Heraclitus:** if transition machinery becomes permanent (dual-write service, queue,
  compatibility layer), Epicurus should price the permanent operational burden.
- **Diogenes:** a Heraclitus verdict is evidence for the final argument, not proof of overall
  correctness.

## No recursive self-invocation

The `heraclitus` skill is for the orchestrating/implementing context. The `heraclitus-rollout`
agent is already the specialist context and must not invoke this skill or another Heraclitus
agent. The agent ID names the role; the protocol skill keeps the myth name.


## Example Prompts

- "Apply the Heraclitus skill to split this schema and service rewrite into deployable transition phases."
- "Use Heraclitus to convert this API contract change into an expand-and-cutover plan and challenge the mixed-version states."
- "Review this diff for places where the change is too large to be atomic."
- "Turn this frontend-backend feature rewrite into additive, reversible steps that preserve tenant isolation and permissions."

## Output Contract

When using this skill, return:
- the exact contract being changed
- the chosen rollout strategy and why
- the smallest safe implementation phases
- compatibility requirements between phases
- verification steps
- rollback constraints or data caveats

## Quality Bar

The plan is good only if all of these are true:
- each step is independently understandable
- deployment order is explicit
- old and new states can coexist where necessary
- security and tenant guarantees remain fail-closed
- rollback is credible
- the plan removes temporary compatibility code only after proof
