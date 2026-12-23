# The interview date helper reads some dates and times it should refuse

**Status:** open · opened 2026-12-23 · observed while building the save transaction for #371

`combineInterviewDateTime` in `src/lib/domain/applicationWorkflow.ts` answers null for text it cannot
read, and scheduling and the home visit then refuse. Two kinds of input get through with another value:

- A day the month does not have. `2026-02-31` becomes 3 March.
- Text after the time. `2:00 pm` becomes 02:00, because the pattern is not anchored at its end.

The review notes and the invitation would then carry what was typed and the tracking page something
else. The dialog's date and time boxes cannot produce either value, so only a call made around the page
can.

**Settles when:** both are refused, with a test, or a decision says the page's boxes are enough.
