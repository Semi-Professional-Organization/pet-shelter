# A home visit is recorded once it has happened, by Malaysia's clock

**Decided:** 2026-12-24 · the plan for #371 · closes #357

A visit in 2999 was accepted, and the applicant's tracking page then showed the visit as done. The action
refuses a visit later than now; the form does too, so the reviewer hears before anything is sent. The form
starts at ten this morning, or at the present time before ten.

"Now" is Malaysia's, whatever zone the browser or the server is in. Meeting and visit times are stored as
wall time written as UTC, so the comparison adds eight hours. No database constraint enforces this.

Visits already recorded in the future are left as they are, and the form no longer offers their date.

Pinned by `tests/unit/adoption/applicationWorkflow.test.ts` and "recording a home visit" in
`tests/components/ApplicationReviewControls.test.tsx`.
