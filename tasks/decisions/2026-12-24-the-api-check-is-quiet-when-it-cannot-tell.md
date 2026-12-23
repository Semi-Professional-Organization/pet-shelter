# The API check is quiet when it cannot tell

**Decided:** 2026-12-24

Rule C6 of `npm run api:check` fails CI when a handler reads the query without checking it. It reports
one shape only: `get`, `getAll` or `has` on `searchParams`, in an HTTP method that uses nothing named
like a schema's parser, the helpers it uses from the same file included.

**Why:** earlier versions followed the query to the schema, to catch an unchecked query beside a
checked body and a query copied whole. Each of four review passes found conforming routes that a
version reported: a copy kept in a variable, a query passed to a validator, a query merged with the
body, an exported helper. An error on a correct route blocks a pull request and teaches people to
write exemptions. A miss leaves the route as it was before the check.

**Alternatives not taken:** following values through assignments and calls, which is what a type-checked
program over the route tree would do properly; and making C6 a warning, which nobody has to read.

**Known limits:** the `ceiling:` comment at the top of `docs/reference/api-standard/conformance.ts`.
Before making C6 stricter, run the new version over the "says nothing about" cases in its tests.
