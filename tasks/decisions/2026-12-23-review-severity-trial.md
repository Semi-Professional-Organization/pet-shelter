# Trial severity-based review convergence

**Decided:** 2026-12-23

The owner requested a trial on Midwife a7080d769d77de544dfb0c059f2699e8abff7e87.
Use .github/the-code-review-pass.md as the single rule and PR measurement template.
Severity determines repair obligations separately from evidence. A fixed count can stop
useful repairs or repeatedly reopen minor issues. Compare pass counts and post-merge
escapes before making this permanent. The CLI receives a human-computed count.
Local project rules, task ledger, authorization, verification and deployment controls remain.
No PR or post-merge observation was supplied for this installation.

## Trial follow-up

Use the next ten normal PRs reviewed under the updated rule. Never open a PR to
fill the sample. Keep the observations in each PR using point 9, including why
review stopped. Preserve the rule revision and any changes during the trial.

After ten PRs, write `midwife-trial-report.md` with the PR table and passes per
PR compared with the preceding ten PRs. Say "no baseline" if pass counts were
not recorded and "not measured" for missing observations. Include successes,
failures, underrated findings, the exact final rule and changes during the trial.
Recommend adopt, adjust or drop. Omit secrets, customer data and private code.
