# Scheduling a meeting discards an unsaved status or message to the applicant

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 4 of PR #385, read in the code

In the review dialog, a status picked or a message typed for the applicant on the Review tab, and not
saved, is dropped without a warning when a meet and greet is scheduled: the dialog closes and resets.
PR #385 added a warning for unsaved review notes only (#362), which was its scope.

**Settles when:** the Schedule tab's warning in `src/components/admin/ApplicationDetailDialog.tsx`
covers the status and the message too, with a component test, or a decision says it need not.
