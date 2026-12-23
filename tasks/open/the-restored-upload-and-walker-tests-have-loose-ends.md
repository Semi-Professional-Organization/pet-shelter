# The restored upload tests and the shared file listing have five loose ends

**Status:** open · opened 2026-12-23 · from the review of the pull request for #147 and #154, all rated Low

The review pass found these in the tests that pull request added. None was fixed there, because a
fix to a test is a code change and would have needed a second pass for five minor points.

1. **The raw-session guard no longer lists `.js` and `.jsx`.** `verifiedSessionOnly.test.ts` used
   to, and `tsconfig.json` has `allowJs: true`, so a JavaScript file under `src/` is importable
   source. `src/` holds none today. A file added as `src/lib/foo.js` that authorizes from
   `getCurrentSession()` would be listed by no guard. The fix is one argument:
   `repoFiles("src", ["ts", "tsx", "js", "jsx"])`, with the reason beside it.
2. **`sourceTree.test.ts` requires a `node_modules` folder at the repository root.** A worktree
   whose packages resolve from a parent checkout has none, and the case "never descends into
   node_modules" fails there on its precondition, not on the listing. The same file lists the
   whole repository, which takes in ignored folders such as `.next/` and `scratch/`.
3. **"An empty file sent as a GIF" sends 1,024 zero bytes.** `post()` in `uploadRefusals.test.ts`
   always builds a 1,024-byte body, so a zero-length upload has no test and the case's name is wrong.
4. **One refusal in `uploadRefusals.test.ts` reads only the status.** The signed-in volunteer's
   DELETE asserts 403 and not `code: "forbidden"`, against the lesson the same pull request wrote.
   It also asserts that nothing was deleted, which is what would catch a broken check today.
5. **Nothing tests that `readRepoFile` reads a file once.** The assertion compares two strings by
   value and passes with the cache removed.

**Settles when:** each is fixed in a change that touches these files, with the first shown to
fail on a planted `.js` file, or a decision entry says it stays.
