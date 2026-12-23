# Classify work independently of provider and specialist

**Decided:** 2026-12-23

Use the owner's ordered issue and PR rules in scripts/ops/work-tier.mjs and
scripts/ci/lib/pr-facts.mjs. Reuse the PR label planner. Count code only for size.
Keep provider choice separate so normal model turnover does not change item tiers.
Sensitive edits require at least T3 even on a lower-tier item. The operator identifies
sensitive work and verifies execution capability. No GitHub writes or automatic dispatch.

Verification: node --test scripts/ci/lib/pr-facts.test.mjs passed 28 cases. Profile
syntax and skill sync passed. No live dispatch, independent review or PR pass ran.

## Independent review and corrections

Diogenes requested changes after the first review. The shared map now accepts the repository
spelling of Quality of Life. PRs without type evidence remain untiered unless bot or urgency
rules decide them. Validate tracker counts, line categories on both sides of the diff and the
sensitive boolean. Each regression failed before correction. All 33 tests then passed.
The same Diogenes reviewer accepted the corrected paths after independently checking all 128
local issue records. 123 received tiers and five lacked effort. No GitHub labels were changed.
