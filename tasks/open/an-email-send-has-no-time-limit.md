# An email send has no time limit of its own

**Status:** ASSERTED · opened 2026-12-23 · found while fixing #369, read in the code

`sendRawEmail` in `src/lib/email.ts` calls the provider with no timeout. The sends go through
`scheduleAfterResponse`, which keeps the function alive for them, but only until the route's maximum
duration. If the provider accepts the connection and never answers, the platform stops the function
mid-send, and the email has neither an EMAIL_SENT nor an EMAIL_FAILED entry.

**Settles when:** a send gives up well inside the shortest route budget and writes EMAIL_FAILED, with
a test on a provider that never answers.
