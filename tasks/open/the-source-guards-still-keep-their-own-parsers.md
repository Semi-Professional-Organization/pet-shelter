# The source guards share one file listing, and still keep parsers of their own

**Status:** open · opened 2026-12-23 · left out of #154 on purpose

Since #154 the ten guards that scan the tree list their files through
`tests/support/sourceTree.ts`, and nine read them through it. `homeAnchors.test.ts` takes the
listing, turns the paths back into absolute ones for its import resolver, and reads each file
itself. What each guard does with the text is still its own:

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

**Settles when:** the strippers and resolvers are one each under `tests/support/`, with every
guard still failing on a planted violation, or a decision entry says the copies stay.
