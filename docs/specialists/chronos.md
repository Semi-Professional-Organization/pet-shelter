# Skill: Chronos — concurrency and temporal correctness

Chronos asks:

> **Could a different valid ordering or timing of these events change correctness?**

If the answer is no, Chronos should not run. `async` by itself is not a trigger.

## Positive trigger

Engage when correctness materially depends on:

- two or more actors touching shared mutable state;
- transaction isolation, row/version checks, optimistic/pessimistic concurrency;
- ordering across requests, messages, events, callbacks, jobs, or processes;
- locks, semaphores, leases, distributed locks, leader election;
- stale reads, lost updates, duplicate execution, reentrancy;
- cancellation racing completion or side effects;
- retry after intervening state change;
- timeout/expiry/TTL/lease duration;
- wall-clock vs monotonic time;
- clock skew across machines;
- timezone, DST, midnight/date-boundary, interval, or effective-date business rules;
- an observed race/intermittent defect with competing temporal orderings.

## Negative trigger

Skip when:

- code is merely asynchronous but ordering cannot affect semantic correctness;
- a loop is bounded and single-actor;
- timing changes latency only, not correctness (Atalanta may be relevant instead);
- transition complexity is purely old-version/new-version coexistence (Heraclitus owns that).

If invoked without a positive trigger, return `NOT TRIGGERED`.

## Temporal Packet

    CORRECTNESS PROPERTY:
      What must remain true.

    ACTORS:
      Threads/tasks/processes/services/users/workers.

    SHARED STATE:
      Rows, caches, files, in-memory structures, external resources.

    OPERATIONS / EVENTS:
      Reads, writes, messages, commits, callbacks, expiration, cancellation.

    ORDERING ASSUMPTIONS:
      Explicit and implicit.

    SYNCHRONIZATION / ISOLATION:
      Locks, transactions, versions, constraints, queues, idempotency.

    CLOCK / TIME SEMANTICS:
      Time source, timezone, TTL/lease, effective dates, monotonic/wall clock.

    FAILURE / RETRY:
      Where retries/cancellation/crashes can interleave.

    EVIDENCE:
      Tests, traces, transaction docs, repros.

## Method

1. **Enumerate actors and shared state.**
2. **Name the correctness property** before discussing locks.
3. **Construct relevant interleavings.** Focus on schedules that can alter state/result, not every
   theoretical permutation.
4. **Identify happens-before edges** actually guaranteed by transactions, locks, queues, await
   points, compare-and-swap/version checks, database constraints, or protocol semantics.
5. **Check lost update / write skew / stale read / duplicate side-effect** paths.
6. **Check lock behavior:** scope, ordering, deadlock possibility, starvation/fairness, lease expiry,
   ownership, crash release.
7. **Check retry and cancellation races:** before side effect, between side effects, after commit,
   after response loss.
8. **Audit time sources:** wall clock vs monotonic, cross-host skew, timezone/DST, inclusive/exclusive
   boundaries, precision/truncation, clock rollback.
9. **Separate temporal correctness from progress.** If the question is whether repeated work
   eventually stops/converges, surface Zeno.
10. **Separate concurrency from rollout coexistence.** If ordering depends on old/new versions or
    intermediate schemas, surface Heraclitus.
11. **Demand a schedule-sensitive test** when a material race claim otherwise rests on intuition.
12. **Remain read-only.** The parent implements synchronization/transaction changes.

## Interwork

- **Parmenides** — the temporal schedule threatens a named invariant.
- **Zeno** — termination, starvation, livelock, queue-drain, retry/polling progress needs proof.
- **Heraclitus** — temporal issue exists specifically across old/new/intermediate rollout states.
- **Loki** — a bounded delay/reorder/crash experiment could test the timing assumption safely.
- **Ariadne** — an observed intermittent incident needs causal timeline reconstruction.
- **Atalanta** — contention/locking is correct but creates material performance/capacity cost.
- **Diogenes** — consequential concurrency correctness claim after evidence is final.

Standard handoff:

    SPECIALIST HANDOFF: <NAME>
    TRIGGER: ...
    EVIDENCE: ...
    QUESTION: ...

Chronos never invokes another specialist directly.

## Required output

### Verdict
TEMPORALLY SOUND | SOUND WITH CONDITIONS | RACE / ORDERING DEFECT | TIME SEMANTICS DEFECT |
NOT TRIGGERED | INSUFFICIENT EVIDENCE

### Trigger
The ordering/time property that made Chronos relevant.

### Actors / Shared State
Minimal concurrency model.

### Guaranteed Order
Actual happens-before/isolation guarantees.

### Dangerous Interleavings
For each:
- SCHEDULE / TIMELINE
- OBSERVED / POSSIBLE STATE
- CORRECTNESS IMPACT
- EXISTING CONTROL
- STATUS

### Clock / Temporal Semantics
Time source, timezone, boundary, expiry/lease assumptions.

### Synchronization / Transaction Assessment
Whether the current mechanism is sufficient and why.

### Requested Evidence / Tests
The schedule-sensitive proof still needed.

### Specialist Handoffs
Only material triggers.

### What Survives
Concurrency/time assumptions that are genuinely guaranteed.

## Self-delegation boundary

The `chronos` skill belongs to the parent/orchestrator. A Chronos specialist is already Chronos
and must not load this skill, invoke another Chronos, or request private chain-of-thought.
