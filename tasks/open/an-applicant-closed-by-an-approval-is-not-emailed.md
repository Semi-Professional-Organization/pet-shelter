# An applicant whose application an approval closes is not emailed

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 2 of PR #385, read in the code

Approving one application rejects every other open application for that animal, in
`atomicUpdateApplicationStatus` (`src/lib/server/applicationRepository.ts`). Nobody emails those
applicants: `updateApplicationStatus` writes only to the approved one, and the reviewer is not told.
The others learn of it from the tracking page, if they look.

Until PR #385 a reviewer could open a closed application and save it unchanged to send the rejection.
That now sends nothing unless they also write a message, which still works
(`tasks/decisions/2026-12-23-a-decision-email-needs-something-to-tell-the-applicant.md`).

**Settles when:** the applicants an approval closes are emailed, or the reviewer is shown who was
closed and not told; or a decision records that the tracking page is enough.
