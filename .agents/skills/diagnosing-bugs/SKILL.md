---
name: diagnosing-bugs
description: >
  Diagnosis loop for hard bugs and performance regressions. Use when a bug is reported as broken,
  throwing, failing, slow, intermittent, or hard to reproduce, or when the user says diagnose or
  debug. Build a tight feedback loop before forming a hypothesis, then minimise, instrument, fix,
  and add a regression test.
---

# Diagnosing bugs

This is the full diagnosis loop. Midwife and Ariadne point to it. Use `tdd` for ordinary test-first
work. Use this skill when a failure needs a cause, not only a test.

## Before the loop

Read `AGENTS.md`, the relevant `docs/ledger/decisions/` entries, the code under change, the
requirements, the tests that cover the area, and `docs/testing/agent-check.md` when the repository
check command is not obvious. Read
`.agents/skills/nexometry-ste/references/project-terminology.md` for the repository's terms.

## Redact

You will show commands, outputs, and captured artifacts. Redact every secret first. Write
`<REDACTED>` in its place. Build loops against environment variables, so the credential stays in the
environment rather than in what you show. Captured artifacts carry auth headers. Quote only the
lines that carry the signal.

If the redacted output is not enough to diagnose the bug, say so and ask for a specific artifact.

## Phase 1: Build a feedback loop

This is the skill. Everything else consumes the loop. If you have a tight pass/fail signal that
goes red on this bug, you can find the cause. If you do not, staring at code will not save you.
Spend disproportionate effort here.

Build the loop in roughly this order:

1. A failing test at the closest seam: unit, integration, or end to end.
2. A curl or HTTP script against a running development server.
3. A CLI invocation with a fixture input, diffing stdout against a known-good snapshot.
4. A Playwright script that drives the UI and asserts on DOM, console, or network.
5. A replay of a captured request, payload, event log, or trace.
6. A throwaway harness that exercises the bug path with one function call.
7. A property or fuzz loop when the output is sometimes wrong.
8. A bisection harness when the bug appeared between two known states.
9. A differential loop that runs the same input through two versions or configs.

Tighten the loop. Make it faster, sharper, and deterministic. Assert on the user's exact symptom,
not "it did not crash". Pin time, seed randomness, isolate the filesystem, and freeze the network
where the failure depends on them. A 30-second flaky loop is barely better than no loop.

For a non-deterministic bug, raise the reproduction rate before hypothesising. Loop the trigger,
parallelise, add stress, narrow timing windows, or inject sleeps. A 50 percent flake is debuggable.
A 1 percent flake is not.

### Completion criterion

Phase 1 is done when you can name one command that you have already run, and that is:

- Red-capable: it drives the bug path and asserts the user's exact symptom.
- Deterministic, or pinned to a high reproduction rate.
- Fast: seconds, not minutes.
- Agent-runnable: you can run it unattended.

If you catch yourself building a theory before that command exists, stop. No red-capable command,
no Phase 2.

### When you cannot build a loop

Stop and say so. List what you tried. Ask for access to the environment, a redacted captured
artifact, or permission to add temporary instrumentation.

If a person must click, use a manual harness only to capture the artifact. It does not satisfy the
completion criterion. Convert the artifact into an agent-runnable command, or stop. Do not
hypothesise without a loop.

## Phase 2: Reproduce and minimise

Run the loop and watch it go red. Confirm that it produces the failure the user described, not a
different failure nearby. Confirm that it reproduces across runs, or at a high enough rate to debug.
For an intermittent bug, record the baseline failure rate and the number of runs in the task record.
Capture the exact symptom for later verification.

Minimise the reproduction. Cut inputs, callers, configuration, data, and steps one at a time,
re-running the loop after each cut. Keep only what is load-bearing. A minimal reproduction shrinks
the hypothesis space and becomes the clean regression test.

## Phase 3: Hypothesise

Write three to five ranked, falsifiable hypotheses before testing any of them. Each hypothesis
states its prediction: if this is the cause, changing this will remove the bug, and changing that
will make it worse. If you cannot state the prediction, the hypothesis is a guess. Discard it or
sharpen it.

Record the ranked list in the task record. Show it to the owner when one is available, but do not
block. The owner often has domain knowledge that re-ranks it quickly.

## Phase 4: Instrument

Each probe must map to a prediction from Phase 3. Change one variable at a time. Prefer a debugger
or REPL inspection to logs. If you add logs, put them at the boundaries that distinguish the
hypotheses. Never log everything and grep.

Tag every debug log with a unique prefix such as `[DEBUG-a4f2]`. Cleanup becomes one grep.

For a performance regression, establish a baseline measurement first: a timing harness,
`performance.now()`, a profiler, or a query plan. Bisect the measurement. Measure first, fix second.

## Phase 5: Fix and regression test

Write the regression test before the fix when a correct seam exists. A correct seam exercises the
real bug pattern at the call site. If the only seam is too shallow, a test there gives false
confidence. If no correct seam exists, document that as the finding. The architecture is preventing
the bug from being locked down.

When a correct seam exists:

1. Turn the minimised reproduction into a failing test.
2. Watch it fail. If a fixture or mutation forced the red, prove the change landed.
3. Apply the fix.
4. Watch it pass.
5. Re-run the Phase 1 loop against the original, un-minimised scenario.

## Phase 6: Clean up

Before declaring done:

- The original reproduction no longer reproduces for a deterministic bug. For an intermittent bug,
  run the loop the same number of times as the Phase 2 baseline. Show the failure rate is lower
  than that baseline, or meets the stricter threshold the owner set in the task record.
- The regression test passes, or the missing seam is documented.
- All `[DEBUG-...]` instrumentation is removed.
- Throwaway harnesses and prototypes are deleted or moved to a clearly marked debug location.
- The correct hypothesis is stated in the commit or pull request, so the next debugger learns.

## Handoffs

- **Ariadne** for multiple plausible causes, a consequential root-cause claim, or an intermittent
  failure that crosses a boundary.
- **Argus Panoptes** when a missing signal prevents the next causal link.
- **Chronos** when a different valid ordering or timing changes correctness.
- **Atalanta** for a measured performance or capacity regression.
- **Loki** for a bounded fault-injection experiment that can safely discriminate hypotheses.
- **Nemesis** when the regression test adequacy is materially uncertain.
- **Diogenes** before accepting a consequential root-cause conclusion or completing the change.

## Repo checks

Use the focused command for the changed area, then the relevant check. For the frontend, the
commands live in `apps/app-frontend/package.json`. Vitest does not type-check, so run the Angular
build after a frontend change. For the backend, run the relevant .NET test project. Do not weaken a
test to make the implementation pass. Correct an obsolete test against the current requirement while
preserving coverage that still matters.
