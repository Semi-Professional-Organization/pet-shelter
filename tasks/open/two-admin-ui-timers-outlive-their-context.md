# Three admin UI timers outlive their context

**Status:** open · opened 2026-12-17

Items 1 and 2 were found by #322's review. Both predate #322; its new flows make them easier to
meet.

1. **The sign-in page's rate-limit countdown carries over to the other tab.** On `/admin/login`
   (`src/app/admin/login/page.tsx`) the countdown is page state, and both submit buttons stay
   disabled while it runs. Switching between "Sign In" and "Request Access" clears the message
   but not the countdown, so the other tab's button stays greyed out, for up to a minute, with
   nothing saying why, although sign-in and access requests have separate budgets on the server.
   Fix sketch: reset the countdown when the tab changes, or keep one per tab.
2. **A notice on the Members page can vanish early.** `flashNotice` in
   `src/hooks/useMemberTableController.ts` schedules a 5-second timer to clear the notice and
   never cancels the one before it. Approve one request, then reject another 3 seconds later,
   and the first timer clears the second notice after about 2 seconds. Screen readers still
   announce it when it appears; only the visible notice is cut short. Fix sketch: keep the timer
   in a ref, clear it before scheduling a new one, and clear it on unmount.

3. **An incomplete-export warning can vanish.** Moved here on 2026-12-23 from
   `admin-donation-export-loose-ends.md` (#256). Every transient export notice in
   `src/hooks/useAuditLogController.ts` starts a 4-second timer that clears the notice and is never
   cancelled, so a timer from an earlier export can clear the incomplete-export warning that is
   meant to stay. The fix is the one for item 2.

**Settles when:** each timer is tied to what it belongs to, the tab or the latest notice, with a
test for each, or a decision entry accepts them.
