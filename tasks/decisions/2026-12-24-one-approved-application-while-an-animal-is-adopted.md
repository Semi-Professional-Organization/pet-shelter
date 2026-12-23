# An animal has one approved application while it is marked Adopted

**Decided:** 2026-12-24, by the owner · closes #504

An application closed by an approval could be moved back to Under Review and approved as well, so two
families were told the animal was theirs. An approval is now refused when another application for the
animal is approved **and the animal is Adopted**. The message names the other applicant.

- **Why not refuse on the other approval alone.** Staff set a returned animal back to Available and
  nothing touches its old approval. That approval would then block the next family until somebody
  reopened it.
- **Where.** In `changeInDatabase`, after the lock on the animal's row, so an approval that was ahead in
  the queue is seen.
- **Not covered:** two approvals that already stand. Nothing looks for them.

Pinned by "a second approval for one animal" in the integration suite and in
`tests/integration/db/applications.postgres.test.ts`.
