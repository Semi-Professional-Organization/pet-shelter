# A decision email that fails is recorded only in the audit log

**Status:** ASSERTED · opened 2026-12-23 · found while fixing #387, read in the code

Decision emails are sent after the reviewer has had their answer, so the applications board cannot say
that one failed. The audit log gets an EMAIL_FAILED entry, which a reviewer must go and look for. This
is true of every decision email, and an approval can now send several at once.

Saving the application again does not resend it, because the status is already stored. Writing a
message does.

**Settles when:** the board shows a failed decision email and offers to send it again, or a decision
records that the audit log is enough.
