# The review rule needs five changes before the trial can call it safe

**Status:** open · opened 2026-12-23

The ten-pull-request trial of the severity rule is reported in
[the trial report](../decisions/2026-12-23-midwife-trial-report.md). It recommends keeping the rule with
changes, because no Critical or High finding came up in the ten, so the parts of the rule that handle
those were never used. The rule in `.github/the-code-review-pass.md` stays in force meanwhile.

The changes it suggests, each for the owner to accept or refuse:

1. `review-status.mjs post` refuses to post `success` while a required CI job on that head has failed.
2. The same command, or a CI check, fails when the pull request description has no point 9 record. Four
   of the ten had none.
3. "None observed" after a merge needs a time and what was searched. Two of the ten were written within
   20 seconds of the merge.
4. Say whether a pull request that changes only issue data (JSON) needs a pass. Three of the ten were
   of that kind.
5. Keep recording point 9 on every pull request until the rule has handled at least one Critical or High.

If a Critical or High is found later in one of the twenty pull requests the report compares, write a new
decision that judges the rule again.

**Settles when:** the owner accepts or refuses each of the five.
