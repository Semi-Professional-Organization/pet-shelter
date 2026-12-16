# A scheduled meet and greet is appended to the review notes, not written over them

**Decided:** 2026-12-16

Scheduling a meet and greet wrote the meeting's details as the whole of the application's review
notes, so whatever reviewers had written there was lost (#169, section 3, which left the choice to
the product owner). The owner's brief for the applications batch chose to append, and that is what
`scheduleApplicationInterview` in `src/actions/applications.ts` now does:

- The meeting line (`[Meet & Greet Scheduled: <date> at <time> (<format>) - Location: <place>]`,
  then the coordinator's instructions) is added after the existing notes, separated by a blank
  line. With no notes it is the whole of them, as before.
- The append happens inside the status transaction, from the row the transaction read
  (`atomicUpdateApplicationStatus` takes `{ append }`), not from the mirror's copy, so a note
  another instance wrote a moment earlier is kept rather than overwritten by a stale copy.
- **What the applicant receives is unchanged.** The tracking lookup withheld the review notes
  when they started with a meeting line. After an append the meeting is no longer at the start,
  so the guard became "the notes contain a meeting line" (`publicNotesOf`). An applicant receives
  no review notes once a meeting is scheduled, as before, and their own notes as before when none
  is. Whether review notes should reach the applicant at all predates this and stays open:
  `tasks/open/review-notes-reach-the-applicant-as-public-notes.md`.

The meeting line stays in the notes although the interview columns now hold the same facts: the
portal reads the columns first, but rows from before them carry their meeting only in the notes,
and `readInterviewDetails` still parses it from there.

Reversing this means choosing a new home for the reviewers' notes before replacing them again;
`tests/unit/applicationInterviewScheduling.test.ts` and
`tests/integration/db/applications.postgres.test.ts` pin the append.
