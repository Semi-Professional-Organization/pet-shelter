# A decision email goes out only when there is something to tell the applicant

**Decided:** 2026-12-23

The owner accepted this rule for #361. A save with the email box ticked now emails the applicant only
when the status changed, or the reviewer wrote them a message. Before, every such save did, and the
box is ticked each time the dialog opens, so an internal note on an application approved last month
sent "Application Approved!" again.

- **The status compared is the one the transaction read**, not the action's earlier read, which can
  come from a stale in-memory copy. `atomicUpdateApplicationStatus` answers `statusUnchanged`.
- **A skipped email is still owed.** (Replaced the same day by
  `2026-12-23-a-decision-email-goes-to-the-row-the-save-wrote.md`: the save is now emailed from the
  row it wrote, and no warning is returned.) When the application could not be read, the decision is saved,
  nobody is emailed and the reviewer is told to save again (#376). That second save changes nothing,
  so the board remembers the skip and sends `emailOwed` with it. Dismissing the warning hides it and
  does not forget the skip; only a save that emails the applicant does.
- **The reviewer is told.** The box carries a hint with the rule, and a save that sent nothing says so
  and stays on screen for five seconds.

ceiling: `emailOwed` lives in the open page, without the skipped email's message, and another
reviewer's email in the meantime does not clear it, so an applicant can then be told twice. After a reload the same save emails nobody, and says so;
writing a message sends the email. The same holds when the database commits a decision but the
connection drops before it answers: the reviewer is told the save failed, and the retry finds the
status stored. It is not marked owed, because a refused save can also mean another reviewer made the
same decision and emailed the applicant.

An unchanged status is treated as one the applicant was told, whether they were or not. Saving again
no longer emails someone whose decision was saved with the box unticked, whose email the provider
refused, or whose application an approval closed
(`tasks/open/an-applicant-closed-by-an-approval-is-not-emailed.md`). The way out is the same, and the
notice points to it: write a message.

Pinned by `tests/integration/aSaveThatChangesNothingSendsNoEmail.test.ts` and the "applications review
dialog" cases in `tests/components/ApplicationReviewControls.test.tsx`.
