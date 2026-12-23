# A decision whose answer is lost on the way to the browser shows the browser's own error

**Status:** ASSERTED · opened 2026-12-23 · split from #401, read in the code

When a status save or a meet and greet runs to the end on the server and the answer is lost on its
way back, the save, its audit entries and its emails have all happened. The board then shows
whatever the browser raised: `useApplicationTableController.ts` and `ApplicationDetailDialog.tsx`
put the caught error's own message on screen, which says nothing about the decision possibly being
saved. A reviewer who saves again gets "nothing to email" or a second meeting note.

This is the other half of the case fixed for #401, where the database's answer to the server is
lost: there the server now says what was skipped. Here nothing was skipped and no server text
reaches the screen, so the fix is in the board, which is being moved to new primitives (#420).

**Settles when:** a save that throws in the browser tells the reviewer to check the application
before trying again, with a component test, or the owner decides the browser's text is enough.
