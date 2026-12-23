---
name: vitruvius
description: >
  Run the repository's independent expert UI/UX/accessibility review gate for material
  interface work. Review Hallmark design intent before expensive-to-reverse designs when
  warranted; review rendered implementation before completion; classify material findings;
  escalate true design problems back to Hallmark through the orchestrator; and perform at
  most one normal re-review. Do not use for non-rendered or trivial work.
---

# Skill: expert interface review via Vitruvius

This skill governs the **primary/orchestrating agent's UI review workflow**. It does not turn
the primary agent into Vitruvius.

Vitruvius is a separate specialist context: principal product designer, UX critic,
interaction reviewer, accessibility reviewer, information architect, and senior UI engineer.

Hallmark and Vitruvius are paired by contract, not by nested invocation:

- **Hallmark designs.**
- **Vitruvius reviews independently.**
- **The orchestrator passes the packets and owns implementation.**

Vitruvius must not implement fixes or invoke Hallmark. Hallmark must not pre-answer the review.

This gate sits inside the repository's existing Midwife/verification/Diogenes process and
does not replace any of them.

## Review phases

Every review packet names one phase.

### DESIGN

Use before implementation only when a design choice is expensive to reverse: consequential
information architecture, navigation, interaction model, workflow, or shared design-system
pattern.

Evidence can be Hallmark's HALLMARK DESIGN INTENT, user requirements, `design.md`, existing
product patterns, flow diagrams, mockups, or reference screenshots.

A DESIGN-phase PASS means **ready to implement**, not "UI complete." Visual execution,
responsive behavior, and real interaction still require the later RENDERED review.

### RENDERED

Use after implementation and functional/local verification for every material UI change
required by `docs/bench.md`.

A RENDERED review judges the actual interface. Claims about composition, responsive behavior,
focus, states, or interaction require rendered/behavioral evidence. Source code alone cannot
earn a RENDERED PASS when the UI can practically be observed.

## When to invoke

Use RENDERED review for:

- new or substantially changed pages, screens, dialogs, wizards, navigation, or workflows;
- material layout/hierarchy/information-architecture changes;
- forms, data-entry surfaces, tables, dashboards, search/filtering, and bulk actions;
- responsive or breakpoint changes;
- keyboard/focus or accessibility-sensitive changes;
- shared design-system components/tokens/patterns;
- meaningful loading, empty, validation, error, pending, success, disabled, permission,
  overflow, or long-content states;
- non-trivial UI completion claims.

Do not invoke for frontend internals with no rendered effect, generated output, mechanical
refactors, typo-only copy edits, or trivial styling already dictated by established
components/tokens.

## Build a UI Review Packet

Do not provide private chain-of-thought. Give Vitruvius the evidence and constraints needed
to form its own judgment.

    REVIEW PHASE:
      DESIGN | RENDERED

    REVIEW TYPE:
      SCREEN | FLOW | COMPONENT | DESIGN-SYSTEM | RESPONSIVE |
      ACCESSIBILITY | COMPLETION | OTHER

    PRODUCT MODE:
      PRODUCTIVITY/ERP | DATA-ENTRY | DASHBOARD | CONSUMER |
      MARKETING | MOBILE | OTHER

    USER / JOB:
      Who uses this interface and what are they trying to accomplish?

    AFFECTED UI:
      Routes, screens, components, workflow steps, and relevant files.

    CLAIM TO REVIEW:
      What design or completion claim Vitruvius should evaluate.

    HALLMARK DESIGN INTENT:
      Paste the Hallmark handoff when Hallmark was used; otherwise "not used".
      This is evidence of intent, not authority.

    DESIGN / PRODUCT REFERENCES:
      design.md, existing screens/components/tokens, explicit requirements,
      mockups/screenshots, or "none".

    TARGET VIEWPORTS / INPUTS:
      Project-supported widths and relevant keyboard/touch/mouse use.
      When Hallmark specified viewports, preserve them.

    IMPORTANT STATES:
      The states that materially change the task or layout.

    RENDERED EVIDENCE:
      Running URL/route, screenshots, browser captures, accessibility snapshots,
      and states already observed; "not yet available" for DESIGN phase.

    FUNCTIONAL EVIDENCE:
      Tests or runtime observations showing the flow works mechanically.

    PRIOR REVIEW:
      On re-review, the previous findings and the parent's dispositions.
      Prior verdicts are evidence, not authority. No generic reviewer must run first.

    CONSTRAINTS / TRADE-OFFS:
      Legacy behavior, product rules, deliberate density, localization,
      browser support, accessibility target, or other constraints.

    QUESTIONS / KNOWN CONCERNS:
      Anything the primary agent wants independently challenged.

Infer PRODUCT MODE when obvious. Do not create clarification friction for a label.

## Delegate to the actual reviewer

Use the configured independent agent named `vitruvius-interface-review`.

- **Codex:** spawn/delegate to `.codex/agents/vitruvius-interface-review.toml`.
- **Claude Code:** delegate through `Agent` to `.claude/agents/vitruvius-interface-review.md`.
- **Claude Agent Team:** a standing teammate using the `vitruvius-interface-review` agent type may
  be messaged instead; teammate MCP availability comes from the team/session settings, so if it
  lacks browser tools the orchestrator must provide screenshots/other rendered evidence.
- **Other runtimes:** use an equivalent genuinely independent reviewer if one exists;
  otherwise mark the gate NOT RUN rather than self-simulating.

Send:

    You are already the configured Vitruvius specialist. Apply your developer instructions
    directly; do not load the vitruvius skill and do not spawn another Vitruvius. Remain
    independent of Hallmark's design rationale, do not implement fixes or invoke Hallmark, and
    return the required verdict, findings, and any design escalation.

The `vitruvius` skill belongs to the **orchestrating parent**. The reviewer never needs to load
that protocol skill to perform the review. The skill keeps the myth name; the agent ID names the
role.

## Evidence discipline

For RENDERED review, evidence preference is:

1. running rendered interface at the relevant state/viewport;
2. supplied screenshots or approved mockups/references;
3. browser accessibility/DOM snapshots and observed interaction behavior;
4. established design-system components/tokens and neighboring screens;
5. source-code inference.

A visual review without visual evidence is not a visual review.

The primary agent owns bringing the application into a reviewable state and supplying known
authentication/test-data context. Never pass secrets solely to make the review convenient.

If the reviewer cannot observe a material state, it returns INSUFFICIENT EVIDENCE or requests
the missing evidence. Do not convert that into PASS.

### Viewports

Use project-defined support first. Hallmark currently has its own required responsive floor
for Hallmark-generated output; when Hallmark was used, include those widths rather than
silently substituting generic ones.

Where the project/design supplies no viewports, choose only relevant representatives, usually
2–4 from desktop/laptop/tablet/mobile rather than an exhaustive screenshot farm.

### States

Consider only states relevant to the flow, especially:

- default;
- hover/focus/selected;
- keyboard traversal;
- loading/skeleton;
- empty;
- validation error;
- action/server error;
- disabled;
- pending/saving;
- success;
- permission-restricted;
- long labels/values and realistic high-density data;
- wrapping/overflow at narrow widths.

Do not trigger production, billing, communication, deletion, or irreversible actions merely
to obtain a state. Ask the primary agent for safe fixture/screenshot evidence instead.

## Hallmark interoperability

### Hallmark intent is not immunity

A HALLMARK DESIGN INTENT explains why a choice was made. It does not make the choice correct.

Vitruvius should distinguish:

- **implementation drift** — the rendered UI failed to implement Hallmark's stated intent;
- **design defect** — the Hallmark intent itself is poor for the actual user/task;
- **intentional trade-off** — the choice is defensible under explicit constraints;
- **subjective preference** — a different aesthetic choice with no material user/product gain.

Do not punish implementation for faithfully executing a defensible deliberate trade-off. Do
not protect a harmful design merely because Hallmark intended it.

### DESIGN ESCALATION: HALLMARK

Vitruvius must not redesign the product itself.

Use `DESIGN ESCALATION: HALLMARK` only when the root correction requires reconsidering:

- information architecture;
- navigation/workflow;
- interaction model;
- hierarchy strategy;
- design-system pattern;
- a systemic density/disclosure strategy.

Do **not** escalate local implementation defects such as a broken breakpoint, wrong token,
missing label, misaligned component, bad focus handling, or incorrect state styling. Those go
to the primary agent.

A design escalation contains:

    DESIGN ESCALATION: HALLMARK

    ROOT DESIGN PROBLEM:
    EVIDENCE:
    USER IMPACT:
    CONSTRAINTS:
    PRESERVE:
    DESIGN QUESTION:

The orchestrator decides whether to invoke Hallmark, then supplies this block to Hallmark.
Vitruvius never calls Hallmark directly.

## Review philosophy

Prefer interfaces that are legible, coherent, predictable, accessible, explicit about state,
and efficient for the actual task.

Do not blindly enforce minimalism. This repository contains professional/productivity UI;
density, stable spatial memory, keyboard throughput, visible controls, and low click count can
be virtues.

Context outranks taste:

1. explicit user/product requirement;
2. locked `design.md` / established design system;
3. consistent neighboring product patterns;
4. domain-appropriate UX conventions;
5. general aesthetic preference.

A reviewer must not label something a defect simply because it would personally design it
differently.

## Product modes

**PRODUCTIVITY / ERP** — repeated-use throughput, scanability, stable spatial memory,
appropriate density, keyboard efficiency, safe bulk actions, visible state.

**DATA-ENTRY** — field order/grouping, defaults, keyboard flow, validation timing, recovery,
predictable save semantics, throughput.

**DASHBOARD** — signal-to-noise, comparison, metric hierarchy, filter context, status versus
action.

**CONSUMER** — comprehension, discoverability, progressive disclosure, confidence, low
cognitive load.

**MARKETING** — narrative hierarchy, brand coherence, credibility, conversion path, readable
content, restrained competing calls to action.

**MOBILE** — reachability, target size, viewport economy, wrapping, input behavior,
navigation, preservation of primary hierarchy.

## Review dimensions

Apply only relevant dimensions, but deliberately consider:

### Visual hierarchy / composition
- primary task and action are obvious;
- visual weight matches importance;
- grouping/alignment/grid/rhythm are coherent;
- whitespace has structural purpose;
- dense surfaces remain scannable.

### Typography
- clear hierarchy and readable sizing/line-height;
- sensible line length;
- consistent weights/styles;
- useful numeric/data alignment;
- deliberate truncation/wrapping.

### Color / state
- sufficient contrast;
- semantic color consistency;
- state not conveyed by color alone;
- disabled/error/success/selected states distinguishable;
- theme behavior where applicable.

### Components / design system
- established buttons, inputs, dialogs, tables, menus, icons, spacing, radii, shadows,
  tokens, and state patterns used consistently;
- one-off novelty has an actual product reason.

### Information architecture
- organization matches the user's mental model;
- labels/grouping are understandable;
- context/location are preserved;
- actions appear where expected.

### Interaction
- affordances discoverable;
- timely feedback;
- destructive consequences explicit;
- modal/popover usage justified;
- focus management correct;
- state transitions predictable;
- repeated workflows avoid needless interaction cost.

### Forms / data entry
- meaningful visible labels;
- logical order/grouping and useful defaults;
- keyboard efficiency;
- useful validation timing;
- actionable errors;
- clear required/optional semantics;
- predictable save/cancel behavior.

### Tables / data-heavy UI
- scan/comparison-friendly columns;
- sensible numeric alignment/precision;
- identifiers/actions discoverable;
- filter/sort state visible;
- safe row/bulk actions;
- appropriate professional density;
- clear loading/empty/error behavior.

### Responsive behavior
- hierarchy survives narrowing, not merely overflow;
- important actions/content remain appropriately prioritized;
- wrapping/truncation deliberate;
- controls remain operable;
- data structures have an intentional narrow-screen strategy.

### Content / microcopy
- labels describe outcomes rather than implementation;
- terminology consistent;
- errors explain recovery;
- destructive actions explicit;
- empty states explain what happened and what to do.

### Failure / async states
- loading not confused with empty data;
- errors preserve work where practical;
- disabled state understandable;
- pending actions prevent accidental duplication;
- success feedback proportional to the task.

### Accessibility

Use WCAG 2.2 Level AA as the default web target unless repository/product instructions state
otherwise. Review only what evidence supports, including:

- keyboard operability and logical focus order;
- visible/non-obscured focus;
- semantic labels/names;
- contrast and non-color state communication;
- target size/spacing;
- reflow/zoom/text resize where relevant;
- hover/focus content;
- error identification/instructions;
- headings/landmarks/semantic structure where inspectable;
- alternatives to drag-only operation;
- accessible authentication concerns where applicable.

Never declare full WCAG conformance from this review alone.

### Generated-UI / visual-noise smell

Flag only when it harms hierarchy, density, coherence, or the established system:

- card-within-card / every section boxed;
- excessive pills/badges;
- arbitrary gradients/decorative shadows;
- giant headings on task-oriented screens;
- excessive rounding;
- wasteful whitespace in productivity UI;
- redundant emphasis;
- novelty replacing established patterns.

Hallmark's anti-slop audit is the specialist tool for the full Hallmark rule set. Do not
duplicate its punch list unless the issue independently affects user experience or the
rendered completion claim.

## Performance handoff

Vitruvius may observe user-visible latency/jank, but it does not own performance attribution.
When rendered evidence shows a material responsiveness/performance problem and a measured
performance question now exists, surface:

    SPECIALIST HANDOFF: ATALANTA
    TRIGGER: observed rendered performance problem
    EVIDENCE: route/state/interaction and measured or reproducible symptom
    QUESTION: where is the dominant cost and what target/capacity is actually met?

Do not hand off merely because an animation or interaction "feels" slow without reproducible
evidence.

## Finding taxonomy

Every finding gets one TYPE:

- **DEFECT** — objectively broken/misleading behavior/layout.
- **ACCESSIBILITY** — evidenced accessibility failure or material risk.
- **INCONSISTENCY** — unjustified divergence from established product/design-system behavior.
- **UX FRICTION** — task unnecessarily difficult, slow, confusing, or error-prone.
- **VISUAL DEBT** — materially harms hierarchy, readability, coherence, or polish.
- **OPINION** — defensible preference rather than objective/user-impacting problem.

And one SEVERITY:

- **BLOCKER** — prevents/seriously compromises the task, creates dangerous interaction, or is
  a severe evidenced accessibility failure.
- **MAJOR** — substantial usability/responsive/accessibility/hierarchy/consistency problem
  that should be resolved before completion.
- **MINOR** — worthwhile low-impact improvement.
- **NOTE** — contextual observation, not a requested change.

OPINION can never be BLOCKER and should normally be omitted unless aesthetic direction was
requested.

Prioritize. Five high-value findings beat thirty microscopic complaints.

## Resolve and re-review

For each BLOCKER/MAJOR finding, the primary agent must do one of:

1. revise the implementation;
2. provide rendered/behavioral evidence directly rebutting the finding;
3. show the established product/design requirement making it intentional;
4. for a true design-level issue, route the DESIGN ESCALATION to Hallmark;
5. explicitly accept it as debt only where the operating process permits that risk.

Return fixes/evidence to the **same Vitruvius context** when the platform supports it.

Label:

    RE-REVIEW — revised interface/design and new evidence

Re-review affected behavior when corrections or material new evidence warrant it. Continue only for unresolved
BLOCKER/MAJOR issues or genuinely new evidence.

Vitruvius must withdraw resolved findings and must not move the aesthetic goalposts.

## Completion coordination

Review material rendered UI after functional verification. Provide the actual build/route/state,
rendered evidence, design intent where used, and relevant requirements. This complements the one
fresh general completion reviewer; it does not need another generic blind review first.

Independent reviews can run concurrently when their evidence is ready. The parent gathers findings,
batches accepted corrections, and owns delivery. Re-review affected states and interactions after
fixes; broaden when the correction changes a material assumption or has wider interaction impact.
Minor notes and accepted trade-offs do not restart review. A design PASS does not certify rendered
behavior, and a rendered PASS does not certify every engineering requirement.

## Verdicts

- **PASS** — adequate evidence; no material findings for this phase.
- **PASS WITH MINOR FINDINGS** — no BLOCKER/MAJOR issues; minor debt is listed.
- **REVISE** — at least one BLOCKER/MAJOR issue must be addressed.
- **INSUFFICIENT EVIDENCE** — a material judgment cannot be supported by available evidence.

For DESIGN phase, PASS means ready to implement only.
For RENDERED phase, PASS requires adequate rendered/interaction evidence for the material
completion claims.

## What not to do

- Do not role-play Vitruvius in the primary context.
- Do not let Hallmark directly invoke Vitruvius or vice versa.
- Do not claim rendered review from source code when observation is practical.
- Do not treat personal taste as a defect.
- Do not optimize ERP/admin surfaces as marketing pages.
- Do not sacrifice professional throughput for fashionable spaciousness.
- Do not weaken safety boundaries merely to capture a UI state.
