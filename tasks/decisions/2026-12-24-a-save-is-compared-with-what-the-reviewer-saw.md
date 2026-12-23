# A save is compared with what the reviewer saw, and a refusal shows what is stored

**Decided:** 2026-12-24 · the plan for #371, with the owner's answers of 2026-12-24 · closes #364, #358 and #445

The transaction compared the application with what it had just read, so a page left open could still save
over a colleague's note or undo a decision. Every save now carries the status and the notes the reviewer
was looking at, and `assertAsSeen` in `src/lib/server/applicationRepository.ts` compares them.

- **Held from the first entry.** Until the reviewer picks a status or types, the dialog follows the
  board's list. After that it keeps what they began from, because the list also moves after this
  browser's own actions, such as recording a home visit. Sending the newest list would then replace a
  note nobody here had read. Opening the Schedule tab holds it too: that tab does not show the status.
- **Two stored values are accepted:** what was seen, and what this same save would store. The second lets
  a reviewer try again after the first answer was lost.
- **Scheduling compares the status only.** It adds to the notes, so it cannot lose a colleague's. The
  owner chose this over refusing on both.
- **A refusal keeps what was typed and shows the stored status and notes.** Saving again then goes
  through: the reviewer has seen them. An entry put back to what it was is no change, and follows the
  stored value. Merging the two texts was not considered worth the code.
- **A refusal the database answered refreshes the board. An unconfirmed failure does not:** the database
  did not answer the save, so it may not answer the list either, and the page would lose the typed text.
- **An answer lost on the way to the browser** says the change may have been saved and where to look. The
  browser's own "Failed to fetch" is logged, not shown.
- **What was seen is required.** A page from before this field, whose request still reaches the action, is told to
  reload. If the deployment changed the action's id, it gets the text for a lost answer instead.

This replaces "Not covered" in `2026-12-23-a-save-works-from-the-row-its-transaction-read.md`.

Pinned by `tests/integration/aSaveIsRefusedWhenTheApplicationMoved.test.ts`, by "a save from a dialog the
list has moved under" in `tests/components/ApplicationReviewControls.test.tsx`, and on PostgreSQL by "a
save made from an older view" in `tests/integration/db/applications.postgres.test.ts`.
