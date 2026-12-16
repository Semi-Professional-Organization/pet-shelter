# CLAIM: staff access requests (#322)

**Claimed:** 2026-12-16 by the Claude Code session "admin registration approval" · branch
`claude/staff-access-requests` · worktree `.claude/worktrees/staff-access-requests`

Holds: a production migration on `UserStatus` and `users`
(`prisma/migrations/manual/20261216_staff_access_requests/`), `requestAccessAction` (was
`registerAction`) in `src/actions/auth.ts`, the members actions and stores, the Members page and
the login page's request tab, and the removal of `STAFF_INVITE_SECRET`.

The plan is the first two comments on #322 (revisions 2 and 3). Comment there before touching any
of the above. Deleted at this session's close.
