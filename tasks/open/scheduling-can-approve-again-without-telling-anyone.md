# Scheduling a meet and greet can approve an application again, unsaid

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 3 of the #387 change, read in the code

`scheduleApplicationInterview` writes back the status it read a moment earlier. If it read Approved and
another reviewer moved the application back to Under Review in between, that write is a new approval:
the animal is marked adopted and its other open applications are closed. The reviewer sees only that
the meeting was scheduled, and nobody is emailed about the approval or the closures.

**Settles when:** scheduling changes the status only from Submitted, with a test on that interleaving.
