# `getPublicPets` takes no filter

**Decided:** 2026-12-23 (#57)

The owner's choice. `getPublicPets` and its alias `getPets` return every animal that is not archived,
and the filter argument they accepted is gone.

No page passed one. The gallery needs the whole list, because its tabs count animals the visitor is not
currently filtered to, so it filters in the browser. What was left was a second copy of the species,
gender, status, age and size rules on a public endpoint. It disagreed with the gallery about a value
neither recognised, and a hand-made request with a number for `search` made it throw.

**Not chosen:** validating the argument through `petFilterSchema`, as the brief in #342 proposed. That
repairs an input nobody sends and keeps two places to change whenever a filter does.

**What it costs.** Every caller receives the whole public catalogue in one payload. That is what they
already received; `src/app/pets/page.tsx` marks the size at which it stops being acceptable.

A request can still carry an argument, since declared parameters do not bind a caller who builds the
request by hand. It is ignored, and archived animals stay out: pinned in
`tests/unit/pets/petCatalog.test.ts` and `tests/integration/softDeleteFiltering.test.ts`.

**Reverse it if** the catalogue outgrows one payload. Filtering on the server then comes back together
with paging and server-side tab counts, not as an argument on this action alone.
