# A decision email goes out only when there is something to tell the applicant

**Decided:** 2026-12-23

The owner accepted this rule for #361. A save with the email box ticked now emails the applicant only
when the status changed, or the reviewer wrote them a message. Before, every such save did, and the
box is ticked each time the dialog opens, so an internal note on an application approved last month
sent "Application Approved!" again.

- **The status compared is the one the transaction read**, not the action's earlier read, which can
  come from a stale in-memory copy. `atomicUpdateApplicationStatus` answers `statusUnchanged`.
- **A skipped email is still owed.** When the application could not be read, the decision is saved,
  nobody is emailed and the reviewer is told to save again (#376). That second save changes nothing,
  so the board, which holds the warning, sends `emailOwed` with it. A save that emails nobody leaves
  the warning standing.
- **The reviewer is told.** The box carries a hint with the rule, and a save that sent nothing says so
  and stays on screen for five seconds.

ceiling: `emailOwed` lives in the open page, like the warning it comes from. After a reload the same
save emails nobody, and says so; writing a message sends the email.

Choosing the status a reviewer already told nobody about (box unticked) and ticking the box later
sends nothing either, for the same reason and with the same way out: write a message.

Pinned by `tests/integration/aSaveThatChangesNothingSendsNoEmail.test.ts` and the "applications review
dialog" cases in `tests/components/ApplicationReviewControls.test.tsx`.
