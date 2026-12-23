# The raw-session guard scans every kind of module, not the shared default

**Decided:** 2026-12-23

Amends one paragraph of
`2026-12-23-source-scanning-tests-share-one-listing-that-refuses-to-be-empty.md`, which says
`verifiedSessionOnly` takes the shared default of `.ts` and `.tsx`, that four guards ask for more,
and that putting `.js` and `.jsx` back is the first item of an open entry. All three are out of
date: the guard now asks for eight extensions, five guards ask for more than the default, and that
item is done and gone from the entry.

`tests/unit/security/verifiedSessionOnly.test.ts` lists `.ts`, `.tsx`, `.mts`, `.cts`, `.js`,
`.jsx`, `.mjs` and `.cjs` under `src/`. The reason is the bundler, not the type checker: a
JavaScript route or helper under `src/` is built and served like a TypeScript one, so a raw session
read in one has to be seen. The first version of this fix tied the list to `allowJs` in
`tsconfig.json`; the review pointed out that turning the option off would not stop such a file
being served, so the tie was removed.

`src/` holds no file of the six extra kinds, so nothing there can show the scan reaches them. The
guard therefore runs the same `scan` function over `tests/fixtures/rawSessionScan/`, which holds
one file of each kind that names a raw reader and one that does not.

**Known limit:** the fixture proves `scan`. If the listing of `src/` were built some other way
than by calling `scan`, no committed file would show it. The limit is marked `ceiling:` in the test.

**Alternative not taken:** widening the shared default in `tests/support/sourceTree.ts` for every
guard. The other guards parse TypeScript or look for patterns that only a `.ts` or `.tsx` file
holds, and a wider default would change what nine of them list for the sake of one.
