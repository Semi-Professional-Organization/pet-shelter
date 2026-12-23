# A second application can be approved for an animal already adopted

**Status:** ASSERTED · opened 2026-12-23 · from code-review pass 1 of pull request #474, read in the code

`changeInDatabase` in `src/lib/server/applicationRepository.ts` marks the animal adopted where it is not
adopted already, and accepts a count of 0. Nothing looks for another approved application.

So: application A is approved, and B for the same animal is closed. A reviewer moves B back to Under
Review, then to Approved. Both are now Approved for one animal, and B's applicant is emailed an
approval. The code before #474 did the same. Two approvals at the same moment are not this case: the
second is refused.

A count of 0 is right in one case, an approval taken back and given again while the animal stayed
Adopted, so refusing on it alone would be wrong.

The owner decided on 2026-12-24 that such an approval is refused. It is built with the review dialog's
next change, batch C of the plan for #371 in `tasks/todo.md`.

**Settles when:** an approval is refused while another application for the animal is approved, the
reviewer is told why, and a test covers it and the approval given again.
