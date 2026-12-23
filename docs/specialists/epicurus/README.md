# Skill: Epicurus — complexity without unnecessary disturbance

Epicurus asks:

> **What complexity can disappear without losing anything that matters, and what complexity
> genuinely earns the burden it creates?**

This skill now owns both the former local `simplifier` scope and the existing Epicurean
architectural complexity budget.

## Choose the scope

    REVIEW SCOPE:
      LOCAL | SYSTEM

Use **LOCAL** for code/control-flow/abstraction simplification.

Use **SYSTEM** for services, queues, caches, frameworks, distributed mechanisms, deployment
units, configuration systems, permanent operational machinery, and agent/process governance that
adds recurring review, context, or coordination cost.

If both are present, evaluate SYSTEM first: deleting an unnecessary mechanism is better than
beautifully simplifying its implementation.

## Boundary with Democritus

- **Epicurus LOCAL** may simplify behavior-preserving control flow and abstractions:
  delete dead machinery, flatten branches, remove brittle duplication, choose lighter
  abstractions, and make domain rules clearer.
- **Democritus** performs structural atomization with **zero intended behavior change**:
  move/split/rename files and types, align namespace/folder structure, split partials,
  consolidate proven-identical helpers, and tidy structural debt.

A shorter implementation is not automatically Democritus; a file move is not automatically
Epicurus.

## LOCAL mode — elegant simplification

### Goal

Produce smaller, clearer code without weakening correctness, readability, or future
extensibility.

Core rule:

> **Simplify behavior first, structure second, syntax last.**

If a shorter version is harder to verify, hides a semantic distinction, or is easier to break,
it is not a simplification.

### Safe to simplify now

- unused imports, variables, branches, and proven-dead helpers;
- repeated literal values that are true constants;
- repeated null checks with identical meaning;
- duplicate construction with the same invariant fields;
- nesting that can flatten with guard clauses;
- repeated branching that has a stable domain-named rule.

### Simplify with caution

- similar functions with small branch differences;
- loop -> array-method rewrites that may hide short-circuiting/mutation;
- lookup-table replacements where keys/behavior may evolve;
- helpers shared across call sites without a stable domain concept;
- optional chaining/nullish rewrites that can change grouping;
- consolidating duplication whose copies have already diverged.

### Usually avoid

- collapsing semantically distinct states such as empty / missing / null;
- inventing shared helpers from one local pattern;
- configuration objects where typed parameters are clearer;
- rewriting only for terseness;
- generic abstractions such as `processData`, `handleItem`, `formatThing`;
- "future-proof" extensibility with no current axis of variation.

### LOCAL process

1. **Understand the contract:** inputs, outputs, side effects, errors, nullability,
   ordering, mutation timing, performance, wire/API semantics.
2. **Classify each opportunity:** safe | caution | avoid.
3. **Choose the lightest abstraction**, in order:
   - delete;
   - inline/flatten;
   - local constant;
   - small private helper;
   - shared domain-named helper;
   - type/strategy/mapper/config only when the real axis of change requires it.
4. **Check brittleness:** did the change hide a rule, change evaluation order, collapse
   states, or couple callers to an unstable detail?
5. **Apply incrementally** in the implementing context and run the repository-required tests.
6. If independent review is useful, delegate the diff to the Epicurus agent
   (`epicurus-complexity`) in LOCAL mode; that agent is advisory/read-only.

Detailed patterns and safety guidance live under this skill:

- `references/patterns.md`
- `references/safety.md`
- `examples/nexometry-examples.md`

### LOCAL quality bar

A simplification is good only when:

- behavior is preserved;
- the new structure is easier to explain;
- future branching/duplication is reduced rather than hidden;
- domain language replaces generic helper language;
- an engineer can extend it without discovering concealed rules.

## SYSTEM mode — permanent complexity budget

Use before or during decisions that introduce or materially expand:

- service/process/deployment unit;
- queue, broker, scheduler, cache, search index, event bus, workflow engine;
- third-party dependency/framework/platform;
- distributed state, replication, dual-write, synchronization;
- generic plugin/configuration/rules subsystem;
- broad abstraction mainly for hypothetical future variants;
- new secret/credential/monitoring/backup/runbook/on-call surface;
- significant build/CI/developer-environment machinery.
- mandatory agent waves, duplicated review gates, manual telemetry forms, or governance layers whose
  recurring cost is not tied to a distinct decision or safety property.

Also use when deciding whether existing machinery can be retired.

### Complexity Packet

    REQUIREMENT / PROBLEM:
    PROPOSED OR EXISTING MECHANISM:
    CONCRETE BENEFIT:
    ALTERNATIVES:
    EXPECTED SCALE / FAILURE TOLERANCE:
    EXISTING INFRASTRUCTURE THAT COULD DO IT:
    SECURITY / COMPLIANCE CONSTRAINTS:
    OPERATING ENVIRONMENT:

For consequential SYSTEM decisions, delegate to the configured `epicurus-complexity` agent for an
independent audit.

### Price the permanent obligations

Deliberately price:

- deployment/versioning;
- health checks/monitoring/alerting;
- logs/traces/debuggability;
- retries/idempotency/backpressure;
- schema/protocol compatibility;
- credentials/secrets/rotation;
- backup/restore/reconciliation;
- local development/test environment;
- CI time and fixture complexity;
- ownership/on-call/support/documentation;
- dependency updates/security advisories;
- capacity/cost scaling;
- failure domains/network partitions;
- migration/rollback/removal cost.

A library has a cost. A service has a larger cost. A distributed consistency mechanism has
a larger cost still. Price it rather than moralizing about line count.

For agent/process machinery, price packet construction, repeated context, queueing, tool calls,
fan-in work, duplicated findings, and correction rounds. Preserve a specialist when it owns a unique
question that changes a decision. Challenge fixed reviewer counts, mandatory serial ordering without
an evidence dependency, and another policy layer added to repair prose that executable checks could
enforce more cheaply.

## Epicurus agent review output

### Verdict
JUSTIFIED | JUSTIFIED WITH CONDITIONS | REDUCE | REJECT

### Scope
LOCAL | SYSTEM

### Benefit / Behavior Preserved
What current requirement or contract the retained complexity serves.

### Complexity Ledger / Simplification Opportunities
For SYSTEM: permanent obligations and costs.
For LOCAL: concrete removable/brittle complexity with semantic-risk notes.

### Simpler Viable Alternative
Only if it satisfies the complete requirement and Parmenides' invariants.

### Future-Proofing Test
Separate demonstrated requirements from hypothetical flexibility.

### Exit / Change Cost
How hard the mechanism/abstraction becomes to remove or evolve.

### Recommendation
What to keep, simplify, delete, defer, or condition on measured thresholds.

### What Is Worth The Cost
Explicitly preserve complexity whose benefit is real.

## Interaction with other specialists

- **Democritus:** zero-behavior structural atomization.
- **Parmenides:** simplicity cannot weaken required invariants.
- **Heraclitus:** a simpler target still needs safe transition states.
- **Atalanta:** performance/scale is being used to justify complexity but the benefit is unmeasured.
- **Phoenix:** a mechanism introduces meaningful backup/restore/failover/recovery obligations.
- **Diogenes:** may challenge whether Epicurus' claimed benefit/cost assumptions are true.

## Anti-patterns

Do not:

- equate fewer lines/files with lower complexity;
- reject services/queues/caches merely because they are complex;
- hide business rules behind generic helpers;
- collapse null/empty/not-provided distinctions without evidence;
- use hypothetical scale to justify current machinery;
- recommend a "simple" design that violates an invariant, security property, recovery need,
  or real scale constraint;
- invoke Epicurus recursively.

## Self-delegation boundary

The `epicurus` skill is for the parent/implementing context. An Epicurus specialist agent is
already Epicurus and must not load this skill or spawn another Epicurus.
