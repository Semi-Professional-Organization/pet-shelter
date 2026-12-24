# Derive issue tiers from the fields that sync will leave on GitHub

**Decided:** 2026-12-23

For #402 this supersedes the label policy in
[the original field-sync decision](2026-12-23-issue-fields-are-set-from-a-file.md).
Use issueTier for managed entries after accounting for omitted fields and explicit clears.
Keep assignments out of the file and pull results. Remove obsolete model and tier labels
even on incomplete issues. Add configured labels and leave unrelated labels alone.

The grouping script still owns group parents. The 17 parents in issue-groups.json had
only the group label and no Task type at verification. They do not qualify as trackers.
An actual tracking Task with children and neither Priority nor Effort receives T4.

Run node scripts/issue-fields.mjs to preview. Create missing repository tier labels
before applying. The read-only preview proposed 111 swaps and no field changes.
Replaying the plan in memory produced zero further actions. No live labels changed.
