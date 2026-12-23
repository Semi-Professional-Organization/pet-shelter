# Give the code-review skill its level before the target

**Learned:** 2026-12-23

Three review agents were each told to call the `code-review` skill with args `<PR number> high`, the
order `.claude/skills/midwife/SKILL.md` section 4 writes and says works either way. All three
reported that the skill ran at `xhigh`: it reads the level only when it comes first, took `high` as
part of the target, and fell back to the last level typed. The passes were valid, but they cost more
than the level the rule asks for, and a session whose last level was `low` would have reviewed below
it without any error.

**Rule:** pass the level first, `high <PR number>`, and have the reviewer state in its report which
level the skill says it ran at. The Midwife skill's "either order ran at `high`" is not true any more.
