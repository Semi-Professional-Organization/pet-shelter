# Approving one application replaces the review notes of the others it closes

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

When an application is approved, `atomicUpdateApplicationStatus` in
`src/lib/server/applicationRepository.ts` closes every other open application for that animal and
writes "Automatically closed: ..." as the whole of each one's `adminReviewNotes`, in Postgres and in
the mirror. Whatever reviewers had written there is lost, and so is a meeting recorded only in the
notes. If the adoption falls through and one of them is reopened, its history is gone.

`main` did the same before PR #334, which made scheduling a meet and greet append (#169) and left
this write alone. `updateManyAndReturn` writes one value to every row, so appending needs a write
per row or an SQL concatenation.

**Settles when:** a closed application keeps its earlier notes with the closing note after them,
shown by a test against PostgreSQL; or a decision accepts the replacement.
