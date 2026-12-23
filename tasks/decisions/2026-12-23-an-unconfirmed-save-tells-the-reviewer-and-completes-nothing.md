# An unconfirmed save tells the reviewer what was skipped and completes nothing

**Decided:** 2026-12-23

When a status save cannot be confirmed (the connection is lost after the commit, before the answer),
the server does not look in the database afterwards to finish the audit entries, emails and
interview date. It tells the reviewer what was not done. The owner chose this small version for #401
on 2026-12-23.

Why not complete the steps (the building session's reasoning, not something the owner stated): the server cannot tell a save that committed from one that did not
without a second read on a connection that has just failed, and a read that finds the new status
cannot tell this save from another reviewer's identical one. Completing on that evidence could audit
and email a decision this reviewer did not make.

What the text promises, and what pins it: `tests/integration/anUnconfirmedSaveSaysWhatWasSkipped.test.ts`
commits the writes, fails the transaction, and checks that no audit entry, email, interview date or
invitation followed. The meet and greet has its own text because its steps differ.

One claim in #401 was not carried into the text. It said the tracking page does not show the
interview date. The page reads the latest meeting note when an application has no interview date,
so the meeting does show; only a moved meeting keeps showing the earlier one, and the text says that.

Known limits, left as they are:

- The audit entries cannot be made up afterwards by the reviewer. The text says they are missing and
  offers no remedy.
- The applicants an approval closed get no email, and the text gives no way to send one short of
  opening each and saving a rejection with a message.
- The same text is shown when the save failed before anything was written. It is worded as "if the
  change is there" for that reason.
