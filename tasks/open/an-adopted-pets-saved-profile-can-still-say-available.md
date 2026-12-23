# An approved adoption does not refresh the animal's saved profile

**Status:** ASSERTED · opened 2026-12-23 · found by review of the outage-fallback fix, read in the code

`/pets/[id]` is saved by Next.js until that animal is edited or the site is deployed. Approving an
application changes the animal's status, but `updateApplicationStatus` in `src/actions/applications.ts`
discards the saved `/admin/applications`, `/admin/pets`, `/pets` and `/`, and not `/pets/<id>`. Only the pet
actions in `src/actions/pets.ts` discard that page. So the public profile can keep offering an animal
that has been adopted. The application form still refuses it, because it reads the database again.

**Settles when:** every application change that can alter an animal's status also discards
`/pets/<id>`, with an action test that reads the discarded paths.
