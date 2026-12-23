# Skill: Democritus — structural atomization

Democritus asks:

> **What are the natural cohesive atoms of this codebase, and can we expose them without
> changing what the system does?**

This is the canonical successor to the former `atomic-refactor` agent identity.

## Boundary with Epicurus

- **Epicurus LOCAL** may simplify behavior/control flow/abstractions while preserving the
  external contract.
- **Democritus** performs **structural** change with zero intended behavior change:
  moves, splits, namespaces, folders, partials, file/type cohesion, duplicate-helper
  consolidation, and structural deletion after deadness is proven.

If the proposed refactor changes business rules, evaluation order, wire formats, API behavior,
state transitions, or architectural mechanism, stop and route it to the primary agent/Epicurus
as appropriate.

## When to engage

Use for:

- namespace <-> folder alignment;
- splitting grab-bag/multi-type files;
- grouping flat folders by domain;
- splitting giant classes into convention-aligned partials;
- relocating tests to mirror source structure;
- consolidating semantically identical duplicate helpers;
- removing proven-dead structural junk;
- untracking build artifacts;
- broad convention-alignment work best performed in verified tracks.

Skip tiny one-file cleanup that the primary agent can do more safely and cheaply.

## Structural Refactor Packet

    SCOPE:
    CURRENT STRUCTURAL PROBLEM:
    DESIRED CONVENTION:
    BEHAVIORAL CONTRACT TO PRESERVE:
    PATH / NAMESPACE / CONFIG CONSUMERS:
    TEST / BUILD COMMANDS:
    KNOWN REPO-SPECIFIC GOTCHAS:
    COMMIT / TRACK CONSTRAINTS:

## Operating contract

1. Discover mechanically; do not build the worklist by eyeballing alone.
2. Check blast radius before moving anything: fully-qualified references, imports/usings,
   path-keyed configuration, CI/test allowlists, project includes, scripts/docs.
3. Make one structural concern per verified track.
4. Prefer moves/splits that preserve content and history; prove semantic equivalence before
   deduplicating.
5. Run the repository-required build/tests for every track before committing.
6. Never infer success from a pipeline tail/grep; inspect the real failure count.
7. Do not bundle unrelated behavior changes.
8. Record anything tempting but outside structural scope instead of doing it.

When the configured Democritus agent (`democritus-refactor`) is available, delegate the packet to
it. It is an implementation specialist, not a read-only reviewer.

## Required result

- structural tracks completed;
- exact files/types moved/split/consolidated;
- verification command + actual result per track;
- commits landed when the operating process permits commits;
- any deliberately excluded behavior change;
- new structural gotcha discovered.

## Self-delegation boundary

The skill belongs to the parent/orchestrator. A Democritus agent is already the structural
specialist and must not load the skill or try to invoke another Democritus.
