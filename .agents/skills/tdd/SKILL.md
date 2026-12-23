---
name: tdd
description: >
  Test-driven development with a red-green-refactor loop. Use when the task asks for test-first
  work, red-green-refactor, or a regression test after the cause is known. Use it when a feature
  needs integration tests, or when a change has a testable seam and no test yet. Skip a one-line
  assertion change in a test that already names the behavior.
---

# TDD: red, green, refactor

TDD is the loop that makes tests worth keeping. Write one failing test, make it pass with the
smallest change, then refactor without changing behavior. Repeat one vertical slice at a time.

## Before the first test

Read `AGENTS.md`, the relevant `docs/ledger/decisions/` entries, the code under change, and the
tests that already cover the area. Read `docs/testing/agent-check.md` when the repository check
command is not obvious. Use the existing test runner and conventions. Do not add a new test
framework or a second way to run the same suite.

## Choose the seam

A seam is the public boundary where a test observes behavior without reaching inside. Test at
seams, never against private methods or internal collaborators.

- Prefer an existing seam to a new one.
- Prefer the highest seam that can express the behavior.
- Prefer fewer seams. One seam that covers the critical path is better than five that cover
  fragments.
- State the seams in the task record or the pull request's acceptance criteria before writing
  tests. When no human is available, state them and proceed. Ask only when a seam choice materially
  changes the design.

If the shape of the interface is itself in question, settle the interface before writing the test.
A test at the wrong seam locks in the wrong interface.

## The loop

1. **Red.** Write one test for one behavior. Run it. See it fail for the right reason: the
   behavior is missing, not the test is broken. If it passes, the test does not exercise the
   change.
2. **Green.** Write the smallest implementation that passes. Run the focused test.
3. **Refactor.** Remove duplication and improve names without changing behavior. Run the focused
   test and the relevant check.
4. **Repeat.** Take the next vertical slice. Do not write all the tests first.

## What a good test is

- It names a behavior that a user or caller can observe.
- Its expected value comes from an independent source: a worked example, a known-good literal, or
  the requirement. It does not recompute the answer the way the code does.
- It is deterministic. Pin time, seed randomness, isolate the filesystem, and freeze the network
  where the test depends on them.
- It is fast. Prefer the smallest setup that reaches the behavior.
- It fails for one reason, and the failure message says what broke.

## Anti-patterns

- **Tautological.** `expect(add(a, b)).toBe(a + b)` passes by construction. Use an independent
  expected value.
- **Implementation-coupled.** Mocking internal collaborators, testing private methods, or reading
  a side channel instead of the interface. The test survives a refactor that preserves behavior.
- **Horizontal slicing.** Writing all tests first, then all implementation. Bulk tests verify
  imagined behavior and go insensitive to real change.
- **Mocking the behavior under test.** Mock at the boundary, not the thing you are checking.
- **Coverage-only.** A test that exists to raise a number, not to catch a defect.

## Mocking

Mock at process, network, clock, and third-party boundaries. Keep the domain logic real. When a
test needs a database, use the repository's existing in-memory or scratch-database pattern. When
the claim is about a real boundary, prefer an integration test over a mock that removes the
boundary.

## Repo checks

Use the focused command for the changed area, then the relevant check command. For the frontend,
the commands live in `apps/app-frontend/package.json`. Vitest does not type-check, so run the
Angular build after a frontend change. For the backend, run the relevant .NET test project. Do not
weaken a test to make the implementation pass. If a test encodes obsolete behavior, correct it
against the current requirement and keep the coverage that still matters.

## Handoffs

- `diagnosing-bugs` when the task is a reported defect that still needs a cause. Build the loop
  there, then return here to write the regression test at the seam it identifies.
- `nemesis` reviews whether the suite catches a plausible defect. Use it for a consequential
  claim, an escaped regression, or a critical invariant, not for ordinary test writing.
- `test-writer` is the execution profile for writing tests where the runtime has one. Give it the
  seam and the failing behavior, not the whole design. When the profile is absent, the parent
  writes the test.
- `diogenes` reviews the completed change. TDD is not a substitute for that review.

## When no test is practical

Say so and name the smallest reliable check instead: a build, a type-check, a command with a
known-good output, or a reproduced manual path. Do not invent a test at a seam that does not
exist, and do not call an untested change tested.
