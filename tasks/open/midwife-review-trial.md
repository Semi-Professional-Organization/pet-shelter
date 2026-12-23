# Evaluate the Midwife review rule after ten merges

**Status:** open · opened 2026-12-23

The trial started at 2026-12-23 15:53 UTC+08:00 with the rule in 1e4bc804.
Use point 9 of [the review policy](../../.github/the-code-review-pass.md) for each record.
Exclude PRs whose first counted pass predates the start.

Use the first ten normal PRs to merge after review under the updated rule. Never open a PR to
fill the sample. Keep the observations in each PR using point 9, including why
review stopped. Preserve the rule revision and any changes during the trial.

After the tenth merge, recheck all ten records and write `midwife-trial-report.md`.
Include the PR table. Compare passes per PR and post-merge Critical and High
findings with the preceding ten PRs. State the observation cutoff and any
differences in follow-up time. When a later Critical or High is recorded for
either group, update the report and reassess the recommendation.
Say "no baseline" if pass counts were
not recorded and "not measured" for missing observations. Include successes,
failures, underrated findings, the exact final rule and changes during the trial.
Recommend adopt, adjust or drop. Omit secrets, customer data and private code.

**Settles when:** The owner receives the ten-PR report and recommendation.
Remove the trial link in point 9 when closing this entry.
