# A sponsor's question to the caretaker can be lost when the request ends

**Status:** ASSERTED · opened 2026-12-23 · found while fixing #369, read in the code

`src/actions/sponsors.ts` starts `sendCaretakerQuestionEmail` as a promise nothing holds, then tells
the sponsor the question was sent. A serverless host may freeze the function once the response is
sent, so the email can be lost with neither an EMAIL_SENT nor an EMAIL_FAILED entry. #369 fixed the
same defect in the four application emails; this is the last send still started that way.

**Settles when:** it goes through `scheduleAfterResponse`, with a test that it does.
