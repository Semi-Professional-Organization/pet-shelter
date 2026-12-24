# Skill: Socratic requirement interrogation

Socrates exists to stop the primary agent from solving a precise implementation of an imprecise
problem.

**Core question:** *What exactly do we mean, and what would change if that meaning were different?*

This is a requirements/semantics gate, not a general code review and not an excuse to ask the user
every imaginable question. The primary agent owns orchestration; the independent
`socrates-requirements` agent owns the interrogation when the trigger fires.

## When to use

Use Socrates when **material ambiguity remains after normal repository inspection**, especially:

- a requirement contains overloaded domain words (`customer`, `balance`, `active`, `posted`,
  `available`, `owner`, `delete`, `sync`, etc.);
- several plausible interpretations would produce materially different behavior, data, security,
  UI, or migration choices;
- acceptance criteria are absent or mutually inconsistent;
- a user request conflicts with established repository behavior or another requirement;
- a cross-system feature depends on who owns truth, when a rule applies, or what a state means;
- a destructive/irreversible decision depends on an unstated semantic assumption;
- the user explicitly asks to clarify/specify requirements.

Do **not** invoke Socrates for typo fixes, mechanical refactors, clearly scoped bug fixes with a
reproduction, or questions the repository already answers unambiguously.

## First principle: investigate before asking

Do not turn Socrates into a questionnaire generator.

Before surfacing a question to the human:

1. inspect applicable instructions, domain code, tests, schemas, API contracts, UI copy, and
   existing decisions;
2. distinguish an answer actually established by evidence from one merely inferred;
3. prefer a safe repository-derived answer when the evidence is strong and the decision is
   reversible;
4. ask only when different plausible answers would materially alter the solution or acceptance
   criteria.

A question whose answer would not change the design is noise.

## Build a Socratic Packet

Send the independent reviewer:

    PROBLEM / REQUEST:
      The user's actual request, condensed without changing meaning.

    KNOWN CONTEXT:
      Relevant repository facts, existing behavior, constraints, and explicit user statements.

    TERMS / CONCEPTS:
      Domain words whose exact meaning matters.

    CURRENT INTERPRETATION:
      What the primary agent currently thinks the request means.

    ALTERNATIVE INTERPRETATIONS:
      Material alternatives already noticed, if any.

    EXPECTED DECISION:
      What plan/design/implementation will follow once semantics are settled.

    RELEVANT AREAS:
      Files, schemas, APIs, UI, docs, tests, or decisions Socrates should inspect.

Do not include private chain-of-thought.

## Delegate

Use the actual configured `socrates-requirements` agent when available.

Tell it:

    You are already the Socrates specialist. Interrogate this requirement using your own
    developer instructions. Do not load the socrates skill and do not spawn another Socrates.
    Resolve what repository evidence can resolve; return only materially consequential ambiguity.

If no independent Socrates agent exists in the runtime, apply this skill directly and mark the
result as **non-independent**.

## Required output contract

The result should contain:

### Requirement restatement
A short formulation that would be safe to hand to an implementer.

### Established meanings
Definitions/requirements directly supported by explicit user statements or repository evidence.

### Hidden decisions
Choices the original wording leaves implicit but the implementation cannot avoid making.

### Contradictions / collisions
Conflicts between requirements, repository behavior, policies, or terminology.

### Acceptance criteria
Observable, testable statements. Avoid implementation prescriptions unless the requirement itself
requires them.

### Assumptions safe to proceed with
Only reversible, low-risk assumptions strongly suggested by evidence. State the evidence.

### Blocking questions
Questions requiring the user/product owner. For each, state **why the answer changes the design**
and the materially different outcomes.

### Confidence
What remains uncertain after the interrogation.

## Interaction with other specialists

- **Before Hallmark:** use Socrates if the user/job, workflow semantics, or success criteria are
  unclear; Hallmark should design against settled intent, not guess it.
- **Before Aristotle:** Socrates establishes what words/requirements mean; Aristotle models the
  resulting domain concepts and relationships.
- **Before Diogenes:** Socrates does not replace adversarial plan review. It clarifies the problem;
  Diogenes later challenges the proposed answer.
- **With Parmenides:** if a requirement implies a rule that must *always* remain true, hand the
  settled statement to Parmenides as a candidate invariant.

## Anti-patterns

Do not:

- ask the user to answer facts already discoverable in the repository;
- convert every uncertainty into a blocker;
- ask preference questions whose answers do not change behavior;
- invent "requirements" from conventional wisdom;
- silently pick the interpretation most convenient to implement;
- turn acceptance criteria into a detailed architecture plan;
- invoke Socrates recursively.
