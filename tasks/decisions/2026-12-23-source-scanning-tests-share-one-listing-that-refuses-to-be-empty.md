# Source-scanning tests share one file listing, and it refuses to be empty

**Decided:** 2026-12-23

Ten tests walked the tree themselves (#154). They now call `tests/support/sourceTree.ts`:
`sourceFiles()` for `.ts` and `.tsx` under `src/`, `repoFiles(root, extensions)` for anything
else, `readRepoFile(path)` for the text. (`homeAnchors` takes the listing and reads the files
itself, because its import resolver works on absolute paths.) Three choices in it could reasonably go the other way.

**It lives under `tests/support/`, and no test file moved.** The October survey proposed a
`tests/guards/` project with no harness. That is still possible and is not decided here; a guards
project would import this module from where it is. Moving the files now would have collided with
two open pull requests for no gain in what the guards check.

**An empty listing throws.** Most guards assert that a list of offenders is empty, and a listing
that found no file gives them exactly that. So `repoFiles` fails when a root yields nothing for
the extensions asked. This is a floor under every guard, not a replacement for each guard's own
check that it found the thing it exists to look at: those stay, and `shelterIdentity` gained one.

**The default is `.ts` and `.tsx`, and a wider set is stated at the call.** Four guards ask for
more, each with a comment saying why: `shelterIdentity` (JSON fixtures and the report PDFs),
`docReferences` (tests and the Prisma schema), `databasePoolTls` (scripts, in JavaScript too) and
`hermeticEnvCoversTheCode` (module scripts and `prisma/env.ts`). `verifiedSessionOnly` listed
`.js` and `.jsx` as well with no reason given; it now takes the default, which lists the same 294
files today. The review found the reason afterwards: `tsconfig.json` has `allowJs` on. Putting the
two extensions back is the first item of
`tasks/open/the-restored-upload-and-walker-tests-have-loose-ends.md`.

**Checked by:** the old walkers and the new listing compared file for file for all seven
distinct file sets before the old code was deleted (identical), then one violation planted per
guard: all ten failed. The comparison was a scratch test and is not kept; `tests/unit/sourceTree.test.ts`
pins the listing itself.

**Not done:** the comment strippers and import resolvers are still per guard
(`tasks/open/the-source-guards-still-keep-their-own-parsers.md`).
