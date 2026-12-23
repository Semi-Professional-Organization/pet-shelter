# A suite you cannot run can still assert the line you changed

**Learned:** 2026-12-23

#496 changed what 20 log lines print. The Postgres tier runs only in CI, and the plan set it aside
because "this PR changes no query". One of its tests asserted the text of a changed line, so CI failed.
A unit test asserted the same line through `String(...)`, which became `[object Object]`: it stayed
green and could no longer fail.

**Rule:** before setting a suite aside, search it for what you changed (the log prefix, the function,
the message), not for the reason you think it exists. After changing the type of a logged or returned
value, read every assertion on it, the passing ones included.
