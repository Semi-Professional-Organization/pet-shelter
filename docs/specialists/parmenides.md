# Skill: Parmenidean invariant review

Parmenides asks: **what must remain true while everything else changes, and where is that truth
actually enforced?**

This is narrower than Diogenes and different from Epictetus. Parmenides follows a named
invariant through every relevant path; **Epictetus** attacks trust boundaries and hostile callers;
Diogenes attacks the overall argument.

## When to use

Use Parmenides when correctness depends on rules such as:

- debits equal credits, posting is immutable, or financial periods constrain mutation;
- a tenant/principal must never observe or mutate another tenant's data;
- stock/reservations/allocations cannot enter impossible combinations;
- authorization or privilege rules must hold across UI/API/background paths;
- state machines permit only legal transitions;
- retries/idempotency must not duplicate durable effects;
- data migration must preserve counts, identity, referential meaning, or audit lineage;
- distributed/workflow code depends on exactly-once-like business semantics;
- the user explicitly asks what guarantees or enforces a rule.

Skip ordinary validation that is local, obvious, and low consequence.

## Invariant Packet

    SYSTEM / FLOW:
    CANDIDATE INVARIANTS:
      Explicit requirements, Aristotle output, tests, or primary-agent claims.
    RELEVANT ENTRY POINTS:
      UI/API/jobs/events/imports/admin/maintenance paths.
    STATE STORES / TRANSACTIONS:
    SECURITY / TENANCY CONTEXT:
    FAILURE / RETRY PATHS:
    EVIDENCE ALREADY AVAILABLE:

Delegate to the configured `parmenides-invariants` agent for independent review when available.
Tell it it is already Parmenides; do not ask it to load the `parmenides` skill or spawn another
Parmenides.

## Method

For every material invariant:

1. state it precisely enough that a counterexample is possible;
2. identify its scope and lifecycle — when must it hold, and are temporary intermediate violations
   legal inside a transaction?
3. enumerate every writer/transition that can affect it, including background/admin/import paths;
4. identify the **actual enforcement point**: database constraint, transaction boundary, domain
   service, authorization policy, global filter, validator, idempotency key, etc.;
5. verify that enforcement cannot be bypassed by another path;
6. inspect failure, retry, rollback, concurrency, and partial-success behavior;
7. identify a concrete counterexample that would violate it;
8. map tests/observations that would catch that counterexample;
9. distinguish "documented rule" from "mechanically enforced rule".

## Specialist handoffs

- **Chronos:** invariant enforcement depends on interleaving, isolation, ordering, expiry, lease,
  cancellation, or other temporal semantics.
- **Epictetus:** a hostile caller/input/privilege path should actively attack the boundary.
- **Nemesis:** normally through Diogenes, when a critical invariant is claimed proven primarily by
  tests whose ability to detect a bypass is uncertain.

The parent owns all handoffs; Parmenides never invokes them directly.

## Required output

### Verdict
COVERED | PARTIALLY ENFORCED | BROKEN | INSUFFICIENT EVIDENCE

### Invariant map
For each invariant:
- **STATEMENT**
- **SCOPE / WHEN IT MUST HOLD**
- **ENFORCEMENT POINT(S)**
- **BYPASS PATHS CHECKED**
- **FAILURE / RETRY / CONCURRENCY BEHAVIOR**
- **COUNTEREXAMPLE**
- **PROOF / TEST EVIDENCE**
- **STATUS:** ENFORCED | PARTIAL | VIOLATED | UNPROVEN

### Missing enforcement
Where a rule exists only by convention, duplicated checks, UI behavior, or caller discipline.

### Requested evidence
Exact tests/commands/observations the primary agent should produce when read-only access cannot
establish the invariant.

### Security handoff
If the concern is exploitability/attacker behavior rather than invariant coverage, identify the
specific handoff to **Epictetus** instead of expanding into a generic attacker-centric security review.

### What survived
Invariants with convincing end-to-end enforcement; do not invent gaps to justify the role.

## Interaction with Heraclitus

Parmenides defines what must remain true. Heraclitus checks whether rollout/migration intermediate
states preserve it. For transition-heavy changes, pass the invariant map into Heraclitus.

## Anti-patterns

Do not:
- treat a unit test as proof when another writer bypasses the tested path;
- call UI validation an invariant boundary for server-side state;
- assume a transaction covers external effects it cannot roll back;
- infer authorization from authentication;
- confuse "usually true" with an invariant;
- invoke Parmenides recursively.
