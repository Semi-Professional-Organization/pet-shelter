# The source guards share one file listing, and still keep parsers of their own

**Status:** open · opened 2026-12-23 · left out of #154 on purpose

Since #154 the ten guards that scan the tree list and read files through
`tests/support/sourceTree.ts`. What each does with the text is still its own:

- Two comment strippers: `designSystemGuards.test.ts` blanks comments with regular expressions,
  `homeAnchors.test.ts` with the TypeScript scanner. Read, not run: the first would also blank
  a `//` inside a string.
- Two import resolvers, in `layerBoundaries.test.ts` and `homeAnchors.test.ts`, which try the
  `.ts` and `.tsx` candidates in a different order.
- Tests that find the repository root themselves and read single files with `readFileSync`
  (the October survey counted over twenty, three different ways). `serverActionAuth.test.ts` and one lookup in `homeAnchors`
  list one flat folder each.
- `docs/architecture/layer-graph.mjs` walks `src/` with a fourth copy. It is a script, not a
  test, and cannot import a TypeScript helper.

`verifiedSessionOnly` used to list `.js` and `.jsx` files as well. `src/` holds none, and the
shared default does not list them, so a JavaScript file added under `src/` would be seen by no
guard but `databasePoolTls`.

**Settles when:** the strippers and resolvers are one each under `tests/support/`, with every
guard still failing on a planted violation, or a decision entry says the copies stay.
