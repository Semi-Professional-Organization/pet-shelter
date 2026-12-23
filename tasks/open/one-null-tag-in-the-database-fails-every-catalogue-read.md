# One NULL tag in the database fails every catalogue read

**Status:** open · opened 2026-12-23 · found by the first Postgres run of a test written for the tag
work in the family "Public pet pages"

`pets.tags` is a `text[]`, and Postgres lets an array hold NULL elements. If one row has one, Prisma
refuses to decode it ("Expected a string in column 'tags[1]', got object: null"), and `findMany`
fails for every pet, not only that one. The mapper has a filter for such elements, but it never
runs. The site then treats the read as a database outage. What that looks like depends on the page:

- the public gallery and the sponsor view show the in-memory copy of the animals, with no log line;
- the admin pet list fails, and logs `Prisma pet query failed`;
- a build saves no profiles in advance, and that animal's own profile shows the outage page.

The admin form cannot write a NULL element: its schema takes strings only. An import or a
hand-written UPDATE can. Whether production holds such a row was not checked.

Observed in `tests/integration/db/pets.postgres.test.ts`, which pins the failure. `galleryImages` is
the same kind of column and was not tried.

Beside it: `tagsWithoutTraining` returns a NULL tag as a chip, which would be empty in the quick view.
The card skips it. Nothing sends one to the quick view since #307 deleted the browser's own store.

**Settles when:** a CHECK constraint such as `array_position(tags, NULL) IS NULL` refuses the element,
with the test turned round to expect the refusal, or the risk is accepted in `tasks/decisions/`. The
constraint is a migration on the production database, so it needs the owner's go.
