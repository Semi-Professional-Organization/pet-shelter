# The API conformance check misses some route shapes

**Status:** open · opened 2026-12-14

`npm run api:check` matches source text, so these pass without a finding. The first two were
observed with a probe route or in the tree; the third is read from the patterns.

- **Error bodies (C5).** Only `.json({ error: "literal"` with `error` as the first key is found.
  `notifications/unsubscribe` answers `{ success: false, error: "..." }` and is not reported.
- **Handler declarations (C4, C7 to C10).** Only `export function` counts. `export const POST`
  and `export { handler as POST }` skip every method-based rule.
- **Query reads (C6).** Only `searchParams.get(` is detected, and a `safeParse(` anywhere in the
  file satisfies it.

No route uses the other declaration forms today.

**Settles when:** each shape is detected, with a test, and any route it then reports is fixed or
exempted; or the check moves to the syntax tree.
