# A save replaces notes and a status that changed while the dialog was open

**Status:** ASSERTED · opened 2026-12-18 · raised by review round 3 of PR #334, narrowed 2026-12-23

Two writes to one application at the same moment no longer lose anything. The write is conditional on
the status and the notes its transaction read, so the second is refused and told to reload and retry.
Scheduling takes the status from that same read
(`tasks/decisions/2026-12-23-a-save-works-from-the-row-its-transaction-read.md`).

What is left is slower. The transaction compares with what it read, not with what the reviewer saw:

- The review tab is pre-filled from the board's copy of the notes. A reviewer who changes them sends the
  whole box back, which replaces anything written since that copy was loaded. Notes the reviewer left
  alone are not sent, so a change of status alone keeps the stored ones.
- Both APPROVED and REJECTED may legally return to UNDER_REVIEW. A reviewer whose board still says Under
  Review and who saves only a note undoes a decision made in another session, without a refusal: the
  dialog always sends a status, and the board refreshes only after its own browser's actions.

Within one board the dialog follows the server: a status the reviewer has not touched moves with the
list, and the save sends what is shown. It moves without a notice, so a message typed for the old
status can go out with the new one if the reviewer does not look again (review round 16). A notice
belongs with the refusal below.

The same shape for animals was settled by refusing an edit of an older copy:
`tasks/decisions/2026-12-23-an-edit-of-an-older-copy-is-refused.md`.

**Settles when:** a save is refused when the status or the notes are not the ones the reviewer saw,
the refusal is shown to the reviewer with what they typed kept, and a test saves from a stale board
and finds nothing silently replaced.
