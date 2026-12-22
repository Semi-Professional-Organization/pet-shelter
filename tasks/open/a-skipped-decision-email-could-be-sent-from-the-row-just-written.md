# A skipped decision email could be sent from the row just written

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 2 of PR #376, read in the code

When `updateApplicationStatus` cannot read the application but the save goes through, it sends no email
and warns the reviewer (#369). By then `atomicUpdateApplicationStatus` has put the row its transaction
read into the mirror, address included, so the email could go out without anyone saving again.

PR #376 was scoped to telling the reviewer. Sending instead changes what the action does, and would
leave the warning for a case that may no longer arise.

**Settles when:** the action emails from the written row, with a test that a failed first read still
sends, or a decision records that the warning is enough.
