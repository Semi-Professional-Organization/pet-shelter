# Small points left by the save transaction

**Status:** open · opened 2026-12-23 · from code-review pass 1 of pull request #474, read in the code

1. **A comment promises too much.** The one on `scheduleApplicationMeeting` in
   `src/lib/server/applicationRepository.ts` says the notes and the tracking page cannot name different
   meetings. They can for the values in
   `tasks/open/the-interview-date-helper-reads-some-times-it-should-refuse.md`.
2. **A comment gives a false reason.** The `ceiling:` on `changeApplication` says the in-memory copy is
   read only when the database cannot be. `deleteServerApplication` reads it first.
3. **A deletion is audited from the in-memory copy.** `deleteServerApplication` takes the applicant's and
   the animal's name from this instance's copy when it holds one, so the entry can name an older value.
   This is older than #474, which fixed the same fault for decisions. Reading the row instead settles
   point 2 as well.

**Settles when:** the three are fixed, or the owner declines them here.
