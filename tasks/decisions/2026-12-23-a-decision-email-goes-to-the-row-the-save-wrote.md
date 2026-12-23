# A decision email goes to the row the save wrote

**Decided:** 2026-12-23 · owner's choice on #380 · replaces "A skipped email is still owed" in
`2026-12-23-a-decision-email-needs-something-to-tell-the-applicant.md`

`updateApplicationStatus` used to read the application first, save, and then email from that first
read. When the first read failed and the save went through, it sent nothing and warned the reviewer
to save again (#369, #376).

- **The save answers with who to write to.** `atomicUpdateApplicationStatus` returns `application`:
  the id, pet name, applicant name, email and phone of the row its transaction read. The action
  emails from that and makes no read of its own. With a database it is never this instance's
  in-memory copy, which can be older than the row; the first version of this change used that copy
  and a review caught it.
- **No warning is returned any more.** A save that succeeds has a row, so it has an address.
- **The email is handed no review notes.** It used to be handed the whole application record and
  trusted not to read them.
- **`emailOwed` stays.** The board still marks the applicants an approval closed without emailing
  them (#387), and a save with it set still sends.

ceiling: the address is the one stored when the application was sent. Nothing edits it afterwards
today; if that changes, the transaction's row is still the newest copy there is.

Reversible: restore the first read and the warning from the commit that removed them.
