# A refused application change leaves the board as stale as it was

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 15 of PR #334, read in the code

`updateApplicationStatus` and `deleteApplication` in `src/actions/applications.ts` answer a refusal
before they call `revalidatePath`, so the board gets no fresh list with it. When the refusal is
because another reviewer moved the application on, the row returns to the status that caused it and
every retry is refused the same way until the page is reloaded. A row someone else deleted stays in
the same way. `main` does the same.

**Settles when:** a refusal brings the server's list with it, or the message tells the reviewer to
reload, with a component or action test.
