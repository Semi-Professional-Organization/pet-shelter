# Specialist bench

`AGENTS.md` owns shared selection and review rules. This roster describes capabilities, not
attendance requirements. For advisers, name the unresolved question and the decision their answer
can improve. For execution roles, name the useful bounded deliverable. Gather enough evidence to
assign the job; the parent need not solve it first. Role boundaries alone are not positive triggers.

## The roster

| Specialist | Specialty | Writes | Owns | Engage when | Do not use for |
| --- | --- | --- | --- | --- | --- |
| **Socrates** | requirements | no | requirement semantics / ambiguity | materially different interpretations, undefined terms, contradictory requirements, missing acceptance criteria | clear/mechanical tasks already settled by evidence |
| **Aristotle** | domain model | no | domain ontology / conceptual model | new/confused concepts, ownership/lifecycle/state ambiguity before schema/API/service design | physical relational/index/query design (Pythagoras) |
| **Hermes** | boundary contracts | no | boundary contracts | APIs/DTOs/events/webhooks/serialization/errors/pagination/idempotency/versioning or public-surface changes | deciding domain meaning (Aristotle) or rollout sequencing (Heraclitus) |
| **Pythagoras** | relational schema | no | physical relational schema / ORM structure | dependencies/normalization, keys/constraints, indexes, ORM/query shape, N+1, relational performance | deciding domain concepts (Aristotle) or end-to-end performance attribution (Atalanta) |
| **Parmenides** | invariants | no | invariants / enforcement coverage | accounting, tenancy/authz, inventory, state machines, idempotency, migrations, or any consequential "must always remain true" rule | hostile-caller exploit review (Epictetus) |
| **Epictetus** | security | no | attacker-centric trust boundaries / security | authn/authz, tenant isolation, malicious inputs, privileged capabilities, credentials, confused deputies, leakage | privacy/purpose/retention governance (Themis) or named invariant proof (Parmenides) |
| **Themis** | privacy | no | privacy / data governance | a material change to collection, inference, purpose, access/recipient, transmission, residency, retention, deletion, anonymization, backups, telemetry, or rights workflows for personal/regulatory-sensitive data | ordinary handling that does not change the governed data lifecycle |
| **Ariadne** | root cause | no | causal debugging / root-cause evidence | multiple plausible causes, intermittent/cross-boundary failures, or a consequential root-cause claim | obvious one-hop mechanical failures |
| **Chronos** | concurrency | no | concurrency / temporal correctness | a different valid ordering or timing could change correctness: shared mutable state, isolation, races, locks/leases, retries-after-state-change, cancellation, expiry, clocks/timezones | async/sequential work whose ordering cannot affect correctness |
| **Heraclitus** | rollout | no | transition / rollout correctness | migrations, backfills, mixed versions, contract/schema evolution, feature-flag cutover, rollback, partial deployment | single-version changes with no transition state or catastrophic reconstruction (Phoenix) |
| **Zeno** | termination | no | termination / convergence / bounds | recursion, retries, polling, mutable pagination, reconciliation, re-enqueue loops, schedulers, eventual consistency | ordinary obviously bounded iteration |
| **Atalanta** | performance | no | empirical performance / capacity | stated performance target, observed regression/slowness, measured hotspot, demonstrated scale/capacity concern, or proposed optimization needing validation | a new loop by itself, speculative "performance might matter", or unmeasured micro-optimization |
| **Epicurus** | complexity | no | unnecessary complexity at LOCAL and SYSTEM scale | behavior-preserving simplification or services/queues/caches/frameworks/distributed mechanisms/permanent operational machinery | zero-behavior structural atomization (Democritus) |
| **Cassandra** | pre-mortem | no | prospective pre-mortem / forward risk | high-blast-radius or expensive-to-reverse design/launch with credible future incident cost | routine reversible changes or proving the current argument false |
| **Argus Panoptes** | observability | no | observability / diagnosability | critical async/distributed flows, incidents, rollout/recovery abort signals, progress visibility, or missing evidence blocking another specialist | adding logs without a diagnostic question |
| **Phoenix** | disaster recovery | no | disaster recovery / recoverability | backup/restore/PITR/failover, RPO/RTO, catastrophic durable-state/service loss, recovery obligations of a stateful dependency, or restore drills | normal deployment rollback/retry where durable state remains intact |
| **Loki** | fault injection | no | bounded fault-injection experiment design | resilience claims around timeout, retries, duplicate/reordered delivery, crashes, dependency failure, resume/recovery | autonomous production chaos |
| **Hephaestus** | build integrity | no | build/toolchain/reproducibility | CI/local mismatch, lock/toolchain/generator/container/package/release changes, clean-machine failures, artifact provenance | ordinary feature verification on a stable forge |
| **Seshat** | knowledge integrity | docs | documentation / knowledge source-of-truth integrity, including document RETIREMENT | repo docs, task ledgers/decisions, Layer-N vaults, runbooks, or persistent memory may be stale/inconsistent with live evidence; or a document is suspected settled/superseded and a move to `docs/archive/` is being considered | prose styling or product-code changes |
| **Nemesis** | test adequacy | no | adversarial test adequacy | Diogenes finds a consequential claim depends on uncertain defect-detection power; or an escaped regression/critical invariant/security behavior explicitly warrants mutation/property analysis | ordinary test writing, generic coverage improvement, mechanical work |
| **Democritus** | refactor | yes | zero-behavior structural atomization | namespace/folder drift, grab-bag files, giant classes, partial splits, domain grouping, duplicate-helper structural debt | behavior/API/architecture changes |
| **Leucippus** | commit split | no | atoms of version-control change | a mixed diff needs the fewest coherent independently meaningful conventional commits | code/design review or implementation |
| **Vitruvius** | interface review | no | rendered UI/UX/accessibility review | material rendered interface or interaction changes | UI design generation (Hallmark) |
| **Diogenes** | adversarial review | no | adversarial falsification of consequential claims | plans, architecture, root cause, security, irreversible work, uncertain conclusions, completion | trivial/mechanical work |

`Specialty` is the short label. `Writes` means product source or git history: `no` means the
role does not edit either, though it may run tools, propose commands, or create disposable
artifacts; `docs` means documentation only; `yes` means code or commits. Run `node scripts/ops/agents-list.mjs`
for the same roster in the terminal, with the agent ID of each specialist.

Hallmark is the design skill, paired with Vitruvius's independent rendered review. The helper profiles
`test-writer`, `copywriter`, and `daily-standup` provide execution/reporting when useful to the task;
they need not invent a risk dimension. Use `thetes` for bounded discovery and mechanical work, `talos` for settled implementation,
and `daedalus` for a T4 consultation on a hard decision. Roles describe expertise. Follow
[work tiers](../AGENTS.md#work-tiers) for capability and escalation. Check the available
profiles before routing. A role name alone cannot confirm the model that ran.

## Agent IDs

Prose uses the short name. To spawn a specialist, use its agent ID. The ID names its profile in
each runtime: `.claude/agents/<id>.md`, `.codex/agents/<id>.toml`, and
`.github/agents/<id>.agent.md`, for example `diogenes-adversarial-review.agent.md`.
`diogenes` and `vitruvius` keep parent protocol skills under `.agents/skills/` for mandatory gate
packets; detailed guides for the other 22 specialists live on demand under
[`docs/specialists/`](./specialists/README.md). `node scripts/ops/agents-list.mjs` joins this table to the roster
by the short name. Keep the rows in roster order.

| Specialist | Agent ID |
| --- | --- |
| Socrates | `socrates-requirements` |
| Aristotle | `aristotle-domain-model` |
| Hermes | `hermes-boundary-contracts` |
| Pythagoras | `pythagoras-relational-schema` |
| Parmenides | `parmenides-invariants` |
| Epictetus | `epictetus-security` |
| Themis | `themis-privacy` |
| Ariadne | `ariadne-root-cause` |
| Chronos | `chronos-concurrency` |
| Heraclitus | `heraclitus-rollout` |
| Zeno | `zeno-termination` |
| Atalanta | `atalanta-performance` |
| Epicurus | `epicurus-complexity` |
| Cassandra | `cassandra-premortem` |
| Argus Panoptes | `argus-panoptes-observability` |
| Phoenix | `phoenix-disaster-recovery` |
| Loki | `loki-fault-injection` |
| Hephaestus | `hephaestus-build-integrity` |
| Seshat | `seshat-knowledge-integrity` |
| Nemesis | `nemesis-test-adequacy` |
| Democritus | `democritus-refactor` |
| Leucippus | `leucippus-commit-split` |
| Vitruvius | `vitruvius-interface-review` |
| Diogenes | `diogenes-adversarial-review` |

## Timing and examples

| Point in the task | Useful contribution | Examples |
| --- | --- | --- |
| Understand | Resolve consequential ambiguity before it becomes architecture | Socrates, Aristotle |
| Choose an approach | Check material boundaries, invariants, and transitions before commitment | Hermes, Parmenides, Epictetus, Heraclitus; Diogenes for consequential decisions |
| Implement or debug | Advance an independent deliverable or resolve a real symptom | Democritus, Ariadne, Argus Panoptes, Atalanta, Hephaestus |
| Verify completion | Inspect final code and relevant specialist evidence | fresh Diogenes; Vitruvius for material rendered UI; Nemesis for a concrete adequacy doubt |
| Deliver | Finish requested changes, records, and release obligations | parent; Leucippus or Seshat when their work is useful |

These are routing examples, not pipelines. New evidence can trigger a specialist in any phase.
A slow request may justify Atalanta before its bottleneck is known. A new bounded loop alone does not.
An observed ordering-dependent failure may justify Chronos during development. A routine async call
does not. Fixing a typo does not need the bench; defining ambiguous ownership before schema design may.

## Adjacent roles

- Aristotle establishes domain meaning; Hermes checks contracts; Pythagoras checks the relational
  model. Do not run all three merely because an API touches a database.
- Parmenides traces invariant enforcement; Epictetus attacks trust boundaries; Chronos checks ordering.
  Use multiple roles only when those are distinct material questions in the actual task.
- Ariadne establishes causality; Argus supplies missing visibility; Atalanta attributes performance.
- Heraclitus covers rollout/rollback; Phoenix covers reconstruction after catastrophic durable loss.
- Nemesis identifies plausible surviving defects; Test Writer or the parent writes the targeted test.
- Epicurus challenges unnecessary complexity; Democritus executes behavior-neutral structural changes.
- Hallmark designs; Vitruvius assesses the rendered experience. Taste alone is not a blocker.
- Seshat verifies knowledge and decides archival from the same evidence; no second archival reviewer
  is needed. Preserve active operational fences and immutable historical decisions.
  Give Seshat a bounded audit or repair during implementation when a record already disagrees with evidence.
  The parent retains final review disposition, delivery verification, and session closure.

## Review and handoffs

The `diogenes` skill owns decision/completion packets and dispositions. Use one fresh general
completion reviewer, not both a generic blind reviewer and Diogenes. Provide the actual final diff,
requirements, surrounding paths, and verification evidence. Let it record its independent assessment
before any needed reconciliation of prior verdicts. Sealed candidates and pilots are not required.

For material UI, use the `hallmark` skill when design is needed and the `vitruvius` skill after
functional verification (agent `vitruvius-interface-review`).
A design review can precede an expensive-to-reverse decision; it cannot certify unrendered behavior.
Supply the actual route/build/state and rendered evidence. Missing visual evidence is an explicit
limit, not a source-code substitute for a rendered pass.

Independent specialist work can run concurrently when evidence is ready. Gather the relevant findings
before corrections. The parent owns integration and fix/rebut/defer decisions; reservations and minor
notes do not require another cycle. Re-review affected claims when corrections warrant it, with
stable requirement/path/failure-mechanism identities and prior dispositions.

A specialist handoff names the proposed role, observed trigger, and useful question or deliverable.
It is a recommendation to the parent; children never initiate automatic chains. The same applies to
Teams: the lead assigns review, receives findings, and coordinates any corrections.

Loki and Phoenix remain advisory unless a specific safe experiment is authorized. Themis needs
current authoritative sources for jurisdiction-specific regulatory claims. Independent review
unavailable means NOT RUN, never a simulated verdict.

Apply the shared PR rules in [.github/the-code-review-pass.md](../.github/the-code-review-pass.md).

## Classifying work

The local command reads normalized facts and prints JSON. It never calls GitHub or starts agents.
Use exact GitHub field names as values and label names as strings. Supply the actual count of
sub-issues as a non-negative integer `subIssueCount` for a tracking Task. Priority and effort
are absent for trackers. Use a JSON boolean for `sensitive`. Both `Quality of Life` and
`Quality of life` are recognized.

```powershell
'{"type":"Maintenance","priority":"Low","effort":"S","labels":["documentation"]}' | node scripts/ops/work-tier.mjs issue
'{"pullRequest":{"title":"fix: Correct rounding"},"measured":{"addedByKind":{"product":12},"deletedByKind":{}},"sensitive":true}' | node scripts/ops/work-tier.mjs pr
```

The first example returns T1 under issue rule 4. The second returns T2 under PR rule 6
with a T3 minimum for the edit. Set sensitive on the top-level input for either command.

For PRs use [measure](../scripts/ci/lib/pr-facts.mjs) for both line-count maps. Empty maps
mean measured zero. Unknown line kinds are rejected. Include the linked work issue as
`issue` when present. Without a recognized title prefix or linked type the result reports
missing `type`, unless bot authorship or urgency already determines the tier. To establish
bot-only authorship supply `pullRequest.author` and every commit's author and committer
as login strings. An absent commit list cannot establish bot-only work.
For a linked non-tracker, missing type, priority or effort appears as an `issue.*` field
unless bot authorship or urgency settles the rule. Treat a tier with missing inputs as
provisional. Supply the fields and rerun before dispatch.

The ordered rules live in [issueTier](../scripts/ops/work-tier.mjs) and
[expectedPrLabels](../scripts/ci/lib/pr-facts.mjs). Run
`node --test scripts/ci/lib/pr-facts.test.mjs` to check precedence and boundaries.
