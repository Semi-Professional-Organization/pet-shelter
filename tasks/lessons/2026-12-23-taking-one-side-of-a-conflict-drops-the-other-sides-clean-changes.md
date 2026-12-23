# Taking one side of a conflicted file drops the other side's clean changes too

**Learned:** 2026-12-23

`HomeSections.tsx` conflicted on one comment, above a component my branch had deleted. I ran
`git checkout --ours` on the file. That takes the whole file, not the conflicting part, so it also threw
away another pull request's rewrite of a section further down, which had merged without a conflict.
Typecheck, lint and 57 component test files passed. What showed it was
`git diff --numstat origin/main...HEAD`: 30 added lines in a file where my branch adds none.

**Rule:** resolve the marked part, not the file. After any merge, read the numstat against main for
`src/` and compare each file with what the branch is meant to change. A file with lines you cannot name
is a lost or doubled change, and green tests do not rule it out.
