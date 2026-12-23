# Grouping a new issue stays a manual follow-up

**Decided:** 2026-12-23

A `tasks/open` entry becomes a GitHub issue when the ledger sync runs on `main`, after the pull
request that added it has merged. `.github/issue-groups.json` names issues by number, so that pull
request has no number to put in a group. The new issue sits in no group, and every
`npm run issues:groups` dry run lists it, until a later pull request adds its number and someone
runs `--apply`. That was recorded as an open question on 2026-10-27 (issue #217).

The owner decided on 2026-12-23 that this stays as it is: a new issue is grouped by a follow-up pull
request.

**Why.** A fix in the grouping script would not remove the follow-up. `.github/issue-fields.json`
is keyed by issue number too, and a new issue needs its type, Priority, Effort and labels set there
after it exists. The follow-up pull request is therefore made anyway, and it carries both files:
#437 gave fields and groups to 22 new issues at once, and #447 did the same for two. Read on
2026-12-23, the dry run listed four issues in no group, all four opened that day.

**Rejected:** letting the grouping file name a ledger entry by its path, resolved to an issue when
the plan is made. It needs another read of GitHub (closed mirrors included, or a settled entry's
link would be planned away), changes to the planner and to the generated-state test, and it reopens
`2026-10-21-issue-groups-are-native-sub-issues.md`, which keeps numbers in the file as the one
identity. It would still leave the fields file to a second pull request.

**What would reverse this:** the fields file no longer needing a number per issue, or new issues
waiting in no group long enough to be missed. The dry run's list of ungrouped issues is the signal;
#182 waited six days in October.
