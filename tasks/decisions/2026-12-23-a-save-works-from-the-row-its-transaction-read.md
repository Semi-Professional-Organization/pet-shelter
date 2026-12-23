# A save works from the row its transaction read, and an approval locks the animal first

**Decided:** 2026-12-23 · the plan for #371, approved by the owner · closes #355, #398, #359 and #389

A decision and a scheduled meet and greet are now one change, `changeApplication` in
`src/lib/server/applicationRepository.ts`.

- **One source.** With a database, the status it starts from, the audit entries, the check for the
  approved applicant's own duplicates, who is written to, and this instance's in-memory copy all come
  from the row the transaction read. The two reads that came before the transaction are gone. They
  could disagree with it, and one of them let scheduling approve an application again.
- **The animal first.** An approval locks the animal's row (`FOR NO KEY UPDATE`) before it writes any
  application. Two approvals for one animal used to lock their own applications first and then each
  need the other's, and Postgres ended one with a deadlock. Now the second waits, finds its
  application closed, and is refused. `NO KEY` leaves a new application for the animal free to arrive.
- **Refused, not retried or merged.** The write is conditional on the status and the notes as read. If
  either moved in between, the reviewer was told to reload and retry; since
  2026-12-24 the refusal shows what is stored instead. An append could have been retried
  safely, but a decision could not, and one answer for both is easier to trust.
- **One statement for a meeting.** The note and the interview columns are written together, so neither
  can be saved without the other. The few malformed values that still made
  them differ are refused since 2026-12-24 (#506).
- **A date or time that cannot be read is refused before anything is written.** It used to be written
  into the notes and emailed, while the tracking page kept the earlier meeting.

What this changes in `2026-12-23-an-unconfirmed-save-tells-the-reviewer-and-completes-nothing.md`: an
unconfirmed meet and greet can no longer leave the tracking page on an earlier meeting, so its text
stopped saying so. The "before" status of a repeated save now comes from the database.

Not covered: notes or a status that changed while the dialog was open. The transaction compares with
what it read, not with what the reviewer saw. That was the
rest of #364, settled in `2026-12-24-a-save-is-compared-with-what-the-reviewer-saw.md`.

Pinned by `tests/integration/aSaveReportsTheRowItWrote.test.ts` and, on PostgreSQL, by "two reviewers at
once" in `tests/integration/db/applications.postgres.test.ts`.
