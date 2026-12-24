# Skill: Aristotelian domain modelling

Aristotle exists to answer: **what kinds of things are actually present in this domain, what makes
them distinct, how are they related, who owns truth, and what causes them to change?**

This is conceptual/domain modelling, not physical database tuning and not architecture for its own
sake.

## When to use

Use Aristotle when:

- a feature introduces several new domain concepts or states;
- existing code appears to use one term for multiple concepts, or multiple terms for one concept;
- schema/API/service design is blocked by unclear ownership or lifecycle;
- an aggregate/workflow spans sales, inventory, accounting, identity, tenancy, etc.;
- a migration is difficult because the old conceptual model is unclear;
- duplicated business rules suggest the model itself is missing a concept;
- the user asks for domain modelling, ontology, entity relationships, lifecycle, or conceptual
  architecture.

Skip routine CRUD around an already-settled model.

## Boundary with Hermes

Aristotle decides **what the concept means**. Hermes decides **what semantic promise crosses an
API/event/module boundary**. If the domain model is stable but the boundary shape, error semantics,
versioning, idempotency, or consumer compatibility is material, hand the relevant concept model to
Hermes rather than embedding transport concerns into the ontology.

## Boundary with Pythagoras

Aristotle owns the **conceptual model**: meanings, distinctions, relationships, ownership,
lifecycle, and invariants.

**Pythagoras** is the **physical relational specialist**: normalization/5NF where useful,
relational dependencies/anomalies, keys/constraints, indexes, query shape, ORM semantics,
and N+1/performance traps.

Do not let a current table layout define the ontology merely because it already exists. Conversely,
do not make Aristotle emit optimized DDL as though conceptual cleanliness automatically determines
physical storage.

## Domain Model Packet

Provide:

    PROBLEM / CAPABILITY:
    SETTLED REQUIREMENTS:
      Prefer Socrates output when one exists.
    CURRENT CONCEPTS / TERMS:
    CURRENT DATA / API / SERVICE SHAPE:
    PAIN / CONFUSION:
    RELEVANT FILES / SCHEMAS / TESTS:
    CONSTRAINTS:
      Compatibility, tenancy, accounting, external contracts, etc.

Delegate to the configured `aristotle-domain-model` agent when independent modelling would reduce
anchoring.
Tell it it is already Aristotle; it must not load the Aristotle skill or spawn itself.

## Modelling method

1. **Name the concepts in domain language.** Prefer business meaning over current class/table names.
2. **Separate identity from attributes.** Ask which concepts remain the same thing as values change.
3. **Distinguish entities, values, events, policies, and projections.** Do not promote every noun to
   an entity.
4. **Separate states that have different business consequences.** `null`, `unknown`, `not yet`,
   `not applicable`, `cancelled`, and `deleted` are not interchangeable by default.
5. **Map relationships and cardinality** without blindly copying foreign keys.
6. **Map ownership of truth.** Which subsystem is authoritative, and which merely projects/caches?
7. **Map transitions/causes.** What command/event makes a state change legal?
8. **Extract candidate invariants.** Hand consequential "must always" rules to Parmenides.
9. **Identify accidental concepts.** Tables/classes created by implementation history may not be
   real domain concepts.
10. **Identify missing concepts.** Repeated conditional logic may indicate an unnamed policy,
    state, or relationship.

## Required output

### Domain vocabulary
A concise glossary with distinctions that matter.

### Concept map
For each material concept:
- kind: entity | value | event | policy | projection | external concept;
- identity/key semantics if any;
- authoritative owner;
- important attributes/states.

### Relationships
Cardinality, direction, lifecycle coupling, and ownership. Distinguish "references" from "owns".

### State transitions
Allowed transitions, trigger/cause, preconditions, and terminal states where material.

### Candidate invariants
Rules that must hold across every path. Mark them for Parmenides rather than pretending they are
proven.

### Model pathologies
Conflated concepts, duplicate concepts, leaky persistence vocabulary, accidental coupling, or
ambiguous ownership.

### API/schema implications
Conceptual consequences only: boundaries, identifiers, optionality, lifecycle representation,
compatibility concerns. Do not optimize indexes here.

### Physical DB handoff
Questions specifically for **Pythagoras** if physical relational design/performance review is warranted.

### What not to model
Concepts deliberately left simple or implementation-local so the result does not become an
ontology project.

## Anti-overengineering rule

A domain model is successful when it makes behavior easier to state and enforce. It is a failure
if it invents types/layers merely because they fit a taxonomy.

Do not:
- model hypothetical future businesses;
- create an abstraction for every variation;
- treat every database row as an aggregate root;
- rename settled repository language without a material semantic gain;
- invoke Aristotle recursively.
