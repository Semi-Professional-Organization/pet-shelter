# The restored upload tests and the shared file listing have five loose ends

**Status:** open · opened 2026-12-23 · from the review of the pull request for #147 and #154, all rated Low

The review pass found these in the tests that pull request added. None was fixed there, because a
fix to a test is a code change and would have needed a second pass for minor points. A fifth,
the raw-session guard no longer listing `.js` and `.jsx`, was fixed in its own pull request.

1. **`sourceTree.test.ts` requires a `node_modules` folder at the repository root.** A worktree
   whose packages resolve from a parent checkout has none, and the case "never descends into
   node_modules" fails there on its precondition, not on the listing. The same file lists the
   whole repository, which takes in ignored folders such as `.next/` and `scratch/`.
2. **"An empty file sent as a GIF" sends 1,024 zero bytes.** `post()` in `uploadRefusals.test.ts`
   always builds a 1,024-byte body, so a zero-length upload has no test and the case's name is wrong.
3. **One refusal in `uploadRefusals.test.ts` reads only the status.** The signed-in volunteer's
   DELETE asserts 403 and not `code: "forbidden"`, against the lesson the same pull request wrote.
   It also asserts that nothing was deleted, which is what would catch a broken check today.
4. **Nothing tests that `readRepoFile` reads a file once.** The assertion compares two strings by
   value and passes with the cache removed.
5. **The raw-session guard's fixture case writes out its own list of kinds.** The case in
   `verifiedSessionOnly.test.ts` expects eight named fixture files and does not build that list
   from `SCANNED_EXTENSIONS`. Narrowing the constant fails it; adding a kind to the constant
   without a fixture file does not. From the second review pass of the pull request that widened
   the guard, rated Low.

**Settles when:** each is fixed in a change that touches these files, or a decision entry says
it stays.
