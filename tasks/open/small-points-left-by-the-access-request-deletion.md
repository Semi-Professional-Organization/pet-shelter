# Small points left by the access-request deletion

**Status:** open · opened 2026-12-24 · from the review of #548

1. **A better mark of a staff account.** `deleteExpiredAccessRequests` (`src/lib/server/memberStore.ts`)
   skips a row with a recorded sign-in or an inviter. Its comment says that covers every row that has
   signed in. It misses an account made with the old invite code whose owner never used the sign-in form,
   and a seeded account nobody has used. It matters only if somebody also gives that account a request's
   status by hand in SQL. A request never has a row in `auth_accounts` and these accounts should, so
   adding `accounts: { none: {} }` to the condition covers them. Check that it is still one statement.
2. **Two `ceiling:` comments name no way out.** In the same function: when renewing a lapsed request
   matches no row, `requestAccessAction` could create a new one. In the route: a failed run could be
   reported to someone.
3. **The Invite dialog hides why an invitation was refused.** It stays open and the reason is in the banner
   behind it (`handleInviteSubmit` in `src/hooks/useMemberTableController.ts`). Approve and Reject close
   first for that reason. This is older than the deletion.

**Settles when:** each point is fixed or accepted in a decision entry.
