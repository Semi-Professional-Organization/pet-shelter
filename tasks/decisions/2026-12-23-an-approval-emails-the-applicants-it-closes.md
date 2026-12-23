# An approval emails the applicants whose applications it closes

**Decided:** 2026-12-23

Approving one application rejects the animal's other open ones. Those applicants now get the ordinary
rejection email (#387). The owner asked for the issue to be worked on; the choices below are the
implementing session's and can be reversed.

- **The existing email box governs them too.** Unticked, nobody is emailed. The box says so once
  Approve is chosen. The status menu in the table has no box and always emails, as it did before for
  the one applicant it named.
- **They get no message.** The box below it was written to the approved applicant. The repository hands
  the action only an id, names, an address and a phone number, so no review note can reach the email.
- **The approved applicant's own second application is closed without an email.** Nothing stops a
  person applying twice for one animal, and a rejection beside an approval would contradict it. The
  board says it was closed. Anyone else who applied twice gets one email, not two. A person is an
  address and a name together, ignoring case and spacing, so people who share an address are each
  written to. The cost: under another spelling of their name, the approved applicant's second
  application does get a rejection.
- **The board names who was closed**, and whether they are being emailed, until dismissed. Anyone not
  emailed is marked `emailOwed`, so saving their application with the box ticked sends the rejection.
- **The emails start after the response, a quarter of a second apart, and none waits for another.**
  A slow or failed one cannot hold up the approval or the rest, and the pace stays under the
  provider's limit of ten a second.

ceiling: the reviewer is not told on screen when a send fails; it is in the audit log
(`tasks/open/a-failed-decision-email-is-only-in-the-audit-log.md`). The board's notice and `emailOwed`
live in the open page, so a reload loses them, as
`2026-12-23-a-decision-email-needs-something-to-tell-the-applicant.md` already accepts.

Two more limits. When the box was unticked, somebody who applied twice is owed an email on each
application, so saving both sends two. And when the database commits an approval but the connection
drops before it answers, the retry finds the approval stored and nobody it closed is reported or
emailed; the entry below accepts the same for the approved applicant.

This changes one statement in
`2026-12-23-a-decision-email-needs-something-to-tell-the-applicant.md`: an application an approval closed no longer needs a message
before a later save emails its applicant, as long as the page has not been reloaded.

Pinned by `tests/integration/anApprovalEmailsTheApplicantsItCloses.test.ts` and "the applicants an
approval closes" in `tests/components/ApplicationReviewControls.test.tsx`.
