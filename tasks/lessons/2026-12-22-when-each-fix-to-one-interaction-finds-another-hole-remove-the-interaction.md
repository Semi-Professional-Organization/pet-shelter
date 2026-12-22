# When each fix to one interaction finds another hole, remove the interaction

**Learned:** 2026-12-22

The application review dialog closes itself on a timer after a save, and stayed usable while a
request ran. PR #334's review round 11 found an answer landing in the wrong application's dialog, so
a check that the same one was still open was added. Round 12 found that check swallowing refusals,
and a home visit closing the dialog over unsaved notes, so closing was blocked mid-request and the
notes were tested first. Round 13 found three more: notes typed during the request, a second request
sent during the timer, and the next tab's unsaved work. In-scope findings went 2, 2, 4.

Every one needed the dialog to be live while it was waiting or about to close. One disabled
`<fieldset>` from submit to close, and no self-closing after a home visit, removed the state they
all needed. Round 14 found nothing in scope.

**Rule:** when a second review round finds a new hole in the same interaction, stop adding
conditions. Name the state every finding depends on, and make it unreachable.
