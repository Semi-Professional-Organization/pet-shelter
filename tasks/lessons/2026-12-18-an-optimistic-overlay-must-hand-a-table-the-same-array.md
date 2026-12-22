# An optimistic overlay must hand a table the same array on every render

**Learned:** 2026-12-18

#169 moved the applications board onto `useOptimistic` over the server's list, with an overlay
function that applied the pending change with `rows.map(...)`. While a change is pending, React
runs that function again on every render, and it returned a new array each time. TanStack Table
resets its page index whenever `data` is a new array, and the reset is a state update, so it
rendered the board again, which built a new array, which reset the table again. The page stopped
responding the moment a reviewer saved a decision, until the server answered, and the loop kept
the answer from being shown.

Every unit, integration and component suite passed: 13 component cases drove the board through
saves and refusals in jsdom, and none of them asserted that the rows keep their identity across
renders. The only thing that saw it was the Playwright golden path for application review, which
timed out on its next click (`e2e/specs/04_admin_application_review.spec.ts`, PR #334's CI). The
fix caches the overlay per base list and per change object, both of which React hands back
unchanged on each re-run (`src/hooks/useApplicationTableController.ts`).

**Rule:** an overlay function given to `useOptimistic` must return the same reference for the same
inputs whenever its output reaches anything that compares by identity: a `useMemo` dependency, a
table or list library's `data`, an effect. Cache it on its inputs. Pin it with a test that renders
twice while a change is pending and checks the result with `toBe`, not `toEqual`
(`tests/components/applicationBoardRowsAreStable.test.ts`). A board change that passes jsdom is
not verified until the browser golden path for that board has run.
