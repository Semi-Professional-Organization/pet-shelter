# The tests around an unconfirmed save are looser than they read

**Status:** ASSERTED · opened 2026-12-23 · raised by review pass 2 of PR #444, read in the code

Two Low findings left unfixed when the review of PR #444 stopped, and one older fault it met.

- `tests/integration/aFailedDecisionShowsNoDatabaseText.test.ts` used to compare the whole answer.
  It now matches only the opening sentences, so that the long text is written out in one test file
  and not two. A change that appended the database error's own text to the fixed message would
  pass it: the test searches the log for the review notes, never the answer. The exact texts are
  compared in `anUnconfirmedSaveSaysWhatWasSkipped.test.ts`, but only outside strict persistence,
  so the path through the action's own catch has no exact check.
- The three lost-answer tests in `anUnconfirmedSaveSaysWhatWasSkipped.test.ts` mock `console.error`
  to keep the run quiet. The failure is reported through `console.warn`, so the mock silences
  nothing, and it is restored inline and not in a `finally`.
- Older than the PR: an approval that committed without an answer returns before this server
  instance's in-memory copy is updated. A second save reads the application as already approved,
  so the copies of the applications the approval closed are never marked rejected on this instance.
  A read by id that falls back to that copy when the database cannot be read then shows a closed
  application as still open.

**Settles when:** the first test compares the whole answer again in both persistence modes, the
second mocks the level the code logs at, and the in-memory copy either follows the database after
an unconfirmed save or is no longer read as a fallback.
