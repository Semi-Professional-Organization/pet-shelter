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
so the meeting does show. Only a meeting moved from one that set the interview date keeps showing the earlier one,
so the text says the page may still show an earlier meeting.

Known limits, left as they are:

- Saving the same decision again writes the decision's own audit entry, and the text says so. Its
  "before" status comes from this server instance's copy, which the failed save never updated. The
  entries for an animal marked adopted and for the applications an approval closed are written only
  by the save that approves, so those stay missing.
- The applicants an approval closed get no email, and the text gives no way to send one short of
  opening each and saving a rejection with a message.
- The save also returns before the pages are refreshed. The home page is cached for five minutes,
  so it can show an adopted animal as it was until then. The text does not say this.
- A closed applicant the board has marked as owed an email is emailed by a second save without a
  message, which is why the text says an unchanged decision is "normally" not emailed.
- The same text is shown when the save failed before anything was written. It is worded as "if the
  change is there" for that reason.
