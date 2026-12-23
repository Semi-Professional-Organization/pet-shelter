# The home visit browser test has two loose ends

**Status:** open · opened 2026-12-23 · found by the review of PR #487

In `e2e/specs/07_home_visit_tracking.spec.ts`:

- the tracking page is opened in the signed-in member's browser, so the test would still pass if that
  page came to need a staff session;
- the application is deleted in the last lines of the test, so a failure before them leaves the row in
  a developer's local database. CI's database is thrown away.

**Settles when:** the lookup runs in a signed-out browser, and the deletion runs after a failure too.
