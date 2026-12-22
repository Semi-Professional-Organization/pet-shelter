# Application emails can be cut off when the request ends

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 1 of PR #365, read in the code

`src/actions/applications.ts` starts its emails (confirmation, staff alert, decision, invitation) as
promises nothing holds. A serverless host may freeze the function once the response is sent, so an
email still in flight is lost, with neither an EMAIL_SENT nor an EMAIL_FAILED entry.
`scheduleAfterResponse` in `src/lib/scheduleAfterResponse.ts` exists for this, and the donation,
sponsorship, pet and access-request emails use it.

A decision email can also never start. Outside strict persistence, when `updateApplicationStatus`
fails to read the application and the mirror lacks it, the status transaction can still commit; the
send is skipped, the reviewer is told the review was saved, and again there is neither entry.

The audit write beside it is held by `after()`, but outside development a failed one is not logged,
so an entry can be lost without a trace too.

**Settles when:** the four sends go through `scheduleAfterResponse`, with a test that they do, a
decision whose email was skipped says so, and a
failed audit write is logged in production.
