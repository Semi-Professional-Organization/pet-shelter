# The severity rule stopped reviews early, but ten pull requests cannot show it is safe

**Decided:** 2026-12-23 · settles issue 435. This is the report of the trial in
[the trial decision](2026-12-23-review-severity-trial.md). Its recommendation waits for the owner in
[the open entry](../open/the-review-rule-changes-the-trial-suggests.md); the rule stays in force until then.

## Recommendation: adjust

Keep the rule in use with the changes below. Do not call it proven.

- Reviews ended after 1 to 4 counted passes, and no fixed count was needed to stop them.
- No Critical or High was recorded in any of the ten, before or after merge. So the duty to fix and re-review a Critical or High, and the owner stop in point 8, were never tested.
- One clean pass is weak evidence. In #432 and #441 a later pass or CI found faults that an earlier pass had read past.
- Only 6 of the 10 PRs hold a record in the point 9 format, or close to it. A trial that depends on the record needs it every time.

Proposed changes:

1. Do not post `success` for a pass while a required CI job on that head is red. Today CI is a separate check.
2. Make `review-status.mjs post` or a CI check fail when the PR body has no point 9 record.
3. Do not accept "none observed" without a time of observation and what was searched. Set a minimum delay.
4. Decide whether a small issue-data PR (JSON only) needs a pass. Three of the ten were of this kind.
5. Keep observing until the rule has met at least one Critical or High.

**How weak the evidence is.** Ten PRs merged within 3 hours 8 minutes, in one repository, on one day. Follow-up was under six hours. The groups differ in kind of work, review tool and review effort. Nothing here shows that the rule caused a difference.

## Trial table

Times are 2026-12-23, UTC+08:00. "Status" is the first `Code review` commit status for pass 1, so it is a posting time, not the end of the review. Size and added code lines were computed for this report with the work-tier rules in `pr-facts.mjs`. C/H/M/L is Critical, High, Medium, Low.

| PR | Merged | Change | Passes | First counted pass | Findings by pass (C/H/M/L) | Introduced by fix rounds | Why review stopped |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #431 | 16:31 | review rule, S, 40 | 2 | 16:20, status | 0/0/1/0, 0/0/2/0 | 2 Medium (round 1) | Covering pass, nothing open |
| #434 | 16:43 | issue data, S, 15 | 1 | 16:33, status | 0/0/1/0 | none | not measured |
| #432 | 16:53 | UI feature, L, 2639 | 4 | 16:23, status | 0/0/2/3, 0/0/0/6, 0/0/2/5, 0/0/0/4 | none recorded | Pass 4 covered the head, open 0 |
| #436 | 17:15 | translation fix, M, 194 | 1 | 17:06, status | 0/0/0/4 | no code fix round | not measured |
| #437 | 17:57 | issue data, S, 25 | 1 | 17:30, status | 0/0/1/1 | not measured | not measured |
| #439 | 18:17 | email fix, M, 213 | 1 | 18:10, status | 0/0/0/5 | no code fix round | not measured |
| #441 | 18:52 | email fix, S, 85 | 3 | not measured (a) | 0/0/1/4 (b), 0/0/0/3, nothing new | not measured | not measured |
| #444 | 19:24 | error text fix, M, 224 | 2 | not measured (a) | 0/0/0/6, 0/0/0/4 | no Critical or High; lower not measured | Pass 2 found nothing above Low |
| #447 | 19:36 | issue data, S, 4 | 1 | 19:33, status | 0/0/0/2 | no fix round | Pass 1 found nothing above Low |
| #438 | 19:39 | admin UI, L, 1336 | 2 | 19:01, status | 0/0/1/3, 0/0/0/3 | 2 Low | Pass 2 covered the code, open 0 |

(a) Pass 1 was never posted as a status. For #441 it fell between the PR opening at 18:23 and the fix commit at 18:29. For #444 it fell between 19:02 and 19:09.
(b) The PR body gives the Medium only. The four Low are in `tasks/todo.md`.

- **Owner reratings:** none recorded as changed. #431, #432, #434, #438, #444 and #447 say "none". #436, #437, #439 and #441 say nothing: not measured.
- **Post-merge Critical or High:** none observed for any of the ten as of 22:22. See "Post-merge search".
- **Eligibility:** all ten opened after the 15:53 start, so none can have an earlier counted pass. They are the first ten merges after `#408`, which the trial entry excludes with #410, `#411` and #412. If the owner does not regard issue-data PRs as "normal", #434, #437 and #447 drop out and the sample is seven.

## Baseline table

| PR | Merged | Added code lines | Review count recorded | Critical / High recorded | Rule in use |
| --- | --- | --- | --- | --- | --- |
| #393 | 10:18 | 352 | 2 rounds (commit message) | not measured | older |
| #395 | 10:44 | 581 | 6 rounds | not measured | older |
| #400 | 11:29 | 191 | 5 rounds | not measured | older |
| #390 | 11:46 | 702 | 8 rounds | not measured | older |
| #404 | 12:46 | 12 | 1 low-effort review | "found nothing" | older |
| #406 | 13:48 | 1 | no baseline | not measured | none recorded |
| #403 | 14:18 | 15953 | 21 counted passes | 1 Critical, 1 High, both before merge | first severity rule, which it added |
| #409 | 15:27 | 320 | 5 counted passes | 0 / 0 | first severity rule |
| #412 | 15:55 | 106 | 1 counted pass | 0 / 0 | first severity rule |
| #410 | 15:59 | 341 | 1 counted pass | 0 / 0 | first severity rule |

## Comparison

| Measure | Trial | Baseline |
| --- | --- | --- |
| Passes or rounds per PR, mean | 1.8 (18 over 10) | 5.6 (50 over 9; #406 has no baseline) |
| Median | 1.5 | 5 |
| Mean without #403 | - | 3.6 |
| Mean of older-rule PRs only | - | 4.4 (22 over 5) |
| Post-merge Critical / High | none observed | none observed |

- Older "rounds" and counted "passes" are not the same unit. No baseline exists for severity in the first six.
- Four of the ten baseline PRs already used a severity rule. The baseline is not a clean "before".
- Effort differs. #438 was reviewed at high, and #434, #436, #437, #439, #441, #444 and #447 at medium. #390 was at high, and #410 and #412 ran at xhigh. Fewer passes may partly mean lighter passes.

## Successes

- Eleven Medium findings were recorded, and all were fixed before merge. Six were in product code (four in #432, one each in #438 and #441). Three were in the trial instructions (#431). Two were the same mistake in a PR description (#434, #437).
- The Medium in #441 was a fault the change itself added: a decision email could go to an outdated address. It was fixed with a test.
- In #438 a failing browser test was written for the Medium and passed after the fix.
- Low findings mostly stayed out of the loop, as point 7 asks, and many were recorded in `tasks/open/`.
- CI on `main` passed after all ten merges.

## Failures and gaps

- **Missed by two passes.** #432 pass 2 reported no Medium. Pass 3 then found two Mediums in `Navbar.tsx` and `button.tsx`, in code already present at the heads read by passes 1 and 2. Pass 3 ran only because more code was pushed.
- **Green review on red CI.** The Postgres job failed on three heads of #441, first at 18:26. Pass 2 was posted as `success` at 18:34. The PR body says the job failed once.
- **Extra pass against point 7.** #444 pass 1 found only Low items. A Low-only fix was pushed, which forced pass 2.
- **Records missing point 9.** #436, #437, #439 and #441 have prose and no trial record. #434 lacks the change line and the stopping reason. #431 has the content in its own layout. #444 gives its size as S by leaving out tests; the rule counts them, which makes it M.
- **Statuses missing.** Pass 1 of #441 and pass 1 of #444 were not posted, though point 9 asks for one after each pass. One failed run is recorded: the first attempt on #438 hit a provider quota.
- **Post-merge lines not kept up.** #431, #434, #444 and #447 still say pending. #436, #437, #439 and #441 have no line. #432 and #438 say "none observed", written 16 and 17 seconds after merge. Baseline PRs #403 and #409 did the same within 22 seconds.
- **Underrated findings:** none established. No reviewer rating was challenged on record, so this is untested. This report does not rate findings.

## Post-merge search

Searched: issues and PRs created after each merge, `tasks/open/`, the `main` log and CI on `main`. No revert was found. Follow-ups found:

- `#440` (from #439), `#443` (from #441), `#445` and `#446` (from #444) came from work before merge. The entries call two points of `#446` Low. The others state no severity.
- `#450` fixed three Low notes left by #438.
- `#456` is a design review of the whole site. It states no severity and names none of the ten as the cause. `#463` fixed one of its points, the applications table on phones; that table markup is older than #438.
- Baseline: `#407` (#403, Low) and `#413` (#409, Medium, pre-existing) were known before merge. `#394`, `#396` to `#399`, `#401`, `#424` to `#426` and `#430` also followed that day's earlier merges. None states Critical or High.

## Changes to the rule during the trial

- `09af111e` (#403) added the severity rule at 14:18, before the start.
- `0df2ce45` (#431) is the only change after it, merged at 16:31. It added the failure example and rerating reason to point 4, moved the "no fixed limit" text in point 7, gave examples in point 8, and added change, original severity and stopping reason to the record. It did not change when a review stops.
- The first trial PR is therefore the one that set the final wording. Pass 1 of #432 was posted before that merge.
- Exact final rule: `.github/the-code-review-pass.md` at `0df2ce45`, blob `8ded60ac4b68181ed8698592ba53edbc38be3e4f`. It is unchanged on `main` at `a8cd1deb`.

## Observation cutoff

The cutoff is 2026-12-23 22:22 UTC+08:00. Follow-up is 2 h 43 min to 5 h 50 min for the trial, and 6 h 23 min to 12 h 4 min for the baseline. The baseline had more time for faults to appear. Some deployments were refused by a daily limit, and a later one completed by 19:40. Whether anyone used the changed screens was not measured.

## What would change this recommendation

- **To drop:** a post-merge Critical or High that a counted pass had read and the older rule would probably have caught.
- **To adopt:** the record gaps closed, at least one Critical or High handled under points 7 and 8, and a recheck after some weeks of use with none recorded.
- A later Critical or High in either group means updating this report and judging again.
