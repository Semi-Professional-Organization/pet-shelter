# Evaluate the Midwife review rule after ten merges

**Status:** open · opened 2026-12-23

The trial started at 2026-12-23 15:53 UTC+08:00 with the local rule later committed as 1e4bc804.
Use point 9 of [the review policy](../../.github/the-code-review-pass.md) for each record.
Record the first counted pass time with timezone and source in the trial table.
For PRs open at the start, use the original completed review record or earliest
pass 1 status across heads. Never infer that time from a repost or read SHA.
Exclude earlier reviews (including #408, #410, #411 and #412). A PR opened
after the start cannot have an earlier pass. If eligibility remains uncertain,
list the PR separately with "not measured" and explain the exclusion.

Freeze the pre-trial review sample recorded at 16:00 UTC+08:00 on the same day.
In merge order it is #393, #395, #400, #390, #404, #406, #403, #409, #412 and #410.
The last two merged after the start but had already been reviewed. Later excluded
merges enter neither group and never shift this baseline.

Use the first ten normal PRs to merge after review under the updated rule. Never open a PR to
fill the sample. Keep the observations in each PR using point 9, including why
review stopped. Preserve the rule revision and any changes during the trial.

After the tenth merge, recheck all ten records and write `midwife-trial-report.md`.
Include the PR table. Compare passes per PR and post-merge Critical and High
findings with that fixed baseline. State the observation cutoff and any
differences in follow-up time. When a later Critical or High is recorded for
either group, update the report and reassess the recommendation.
Say "no baseline" if pass counts were
not recorded and "not measured" for missing observations. Include successes,
failures, underrated findings, the exact final rule and changes during the trial.
Recommend adopt, adjust or drop. Omit secrets, customer data and private code.

**Settles when:** The owner receives the ten-PR report and recommendation.
Remove the trial link in point 9 when closing this entry.
