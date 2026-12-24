# Dependabot's titles are kept under the subject limit

**Decided:** 2026-12-23, by the owner. Settles `tasks/open/ci-changes-that-have-not-run-yet.md` and
adjusts `2026-10-20-dependabot-updates-actions-weekly-and-npm-only-for-security.md`, which stands
otherwise.

## What was observed

The open entry waited on two things that a run on a branch could not reach. Both have now run.

1. **Dependabot runs from the default branch.** Since 2026-10-20 it has opened 27 pull requests, and
   its titles capitalize the word after the colon, as was reasoned. One title failed: #321's,
   `ci(deps): Bump actions/setup-node from 7.1.0 to 7.2.0 in the actions group`, is 74 characters
   against a limit of 72. The `Commit messages` check stayed red until a person shortened it a week
   later, and the edit reran the check, which passed. The edge accepted in October was a long
   package name in a security update. This one is the ordinary weekly update of a single action.
2. **A re-run of the Playwright job replaces its report.** In run 43059745037 the first attempt
   failed and uploaded `playwright-report`; the second passed and uploaded the same name, with
   `overwrite: true`. Three other runs did the same. The artifacts had expired by the time of
   reading, so the uploads were read in the jobs' steps and log, not in the artifact list.

## What changed

In `.github/dependabot.yml` the group for GitHub Actions is named `ci`, not `actions`, and its titles
carry no scope. The longest title for today's three actions falls from 79 characters to 68. The
new shape is reasoned from the old titles. The next weekly update shows it.

## Reversible, and why someone might

With only one of the two undone (the group's name, or `include: scope`), an update of
`actions/upload-artifact` alone is over the limit again. With both undone, so is `actions/setup-node`. The npm entry keeps its scope: it has no group, so its titles are shorter.
