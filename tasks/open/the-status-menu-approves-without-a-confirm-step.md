# The board's status menu approves without a confirm step

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 2 of the #387 change, read in the code

The status menu in each row of the applications board saves as soon as its value changes. Choosing
Approved there marks the animal adopted, closes its other open applications and emails the approved
applicant. Since #387 it also emails the applicants it turned down, and moving the application back
does not reopen the others or recall an email. Some browsers change a closed menu's value on each
arrow key, so a keyboard user can pass through Approved on the way to Rejected.

The review dialog has a save button and an email box; the menu has neither.

**Settles when:** the menu asks before it approves, or opens the dialog to do it; or a decision records
that the menu may approve at once.
