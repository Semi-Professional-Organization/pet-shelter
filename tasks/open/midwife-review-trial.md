# Evaluate the adjusted review rule after ten ordinary merges

**Status:** open · opened 2026-12-23

The first ten-PR trial ended at #438. It recorded 18 passes including a Low-only
repair on #444. Missing timestamps and uneven follow-up limited comparison.
Keep its sample fixed in merge order (#431, #434, #432, #436, #437, #439,
#441, #444, #447, #438). Preserve its report and original rule separately.

Start trial two when the adjusted rule first lands on main. Exclude its own
rollout, artificial PRs, and reviews already started under the earlier rule.
Take the first ten ordinary PRs reviewed under the adjustment in main merge
order. Keep uncertain eligibility, missing reviews and pending PRs separate.
Record deviations even when fields are missing. Never create work to fill a slot.

Check the record generator against real Git diffs, missing evidence, Low-only
continuation and reposts. Compare passes, reasons for extra passes, impact
assessments, fix regressions and record completeness. For both cohorts inspect
each PR at 7 and 30 elapsed days after merge. Record observation dates, evidence,
attribution, original finding ID where available and discovery date. Compare
only equal windows with adequate coverage. Flag late or missing checks. Keep
the two-round owner stop active. Preserve rule revisions and report an interim
result after ten merges, then reassess at each complete window.

**Settles when:** The owner receives the second report with both follow-ups,
limitations, underrated findings and an adopt, adjust or drop recommendation.
