# Removing one of two ways to save moves its users onto the other's payload

**Learned:** 2026-12-23

The applications board could change a status from a row menu or from the review dialog. Removing the
menu looked like a change to the screen only. The menu sent `{ id, status }`; the dialog also sent its
copy of the review notes, so every change of status from an old board began to overwrite a colleague's
newer note. All the tests passed. The review pass on pull request #463 found it.

**Rule:** before removing one of two controls that write the same record, compare the payloads they
send. For each field that only the survivor sends, check what an old or untouched value now does.
