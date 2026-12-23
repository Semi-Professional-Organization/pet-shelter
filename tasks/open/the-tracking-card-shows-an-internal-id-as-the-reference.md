# The tracking card shows an internal id as the reference

**Status:** open · opened 2026-12-23 · found by the review of PR #487

`src/app/applications/track/page.tsx` prints `result.id` beside "Reference". The lookup also answers
with `referenceCode`, the code the applicant was given and typed in. The card therefore shows a value
the applicant has never seen.

**Settles when:** the card shows the reference code, and the id only for an application without one.
