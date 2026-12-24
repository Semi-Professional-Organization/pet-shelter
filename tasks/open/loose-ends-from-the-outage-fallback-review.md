# Loose ends from the review of the outage-fallback fix

**Status:** open · opened 2026-12-23 · Low findings of the one review pass and the completion review;
no page or record is wrong because of them today

- **The profile's refusal carries the database's own error.** `refuseUnreadable` in
  `src/lib/server/petRepository.ts` throws `PetStoreUnavailableError` with the query's error as its
  `cause`, and Next.js prints an error a page throws with its cause. The query holds only an animal's id,
  so what could reach the host's log is a host name or a database user. `DatabaseReadError` in
  `src/lib/persistenceMode.ts` has no cause for this reason.
- **Two assertions cannot see a leak they look for.** `tests/integration/anOutageIsNotShownAsRecords.test.ts`
  and `tests/components/PetProfileError.test.tsx` search `JSON.stringify` of the logged values, which
  drops an Error's message (`tasks/lessons/2026-12-23-json-hides-an-errors-message-from-a-log-assertion.md`).
  Use `inspect` from `node:util`.
- **No test renders the page itself during an outage.** The tests cover `getPetById`,
  `generateStaticParams` and the error screen. If `src/app/pets/[id]/page.tsx` caught the error and
  called `notFound()`, the saved "not found" would come back and every test would still pass.
- **One comment is out of date.** In `submitApplication` (`src/actions/applications.ts`) it says the
  profile page may answer from the in-memory copy during an outage. It no longer does.
- **The error screen names one cause.** `src/app/pets/[id]/error.tsx` says the records are out of reach. A
  record the code cannot read, or a fault in the page's own code, lands on the same screen.

**Settles when:** each is fixed or accepted here with a reason.
