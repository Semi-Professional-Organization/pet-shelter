# A decision email that fails is recorded only in the audit log

**Status:** ASSERTED · opened 2026-12-23 · found while fixing #387, read in the code

Decision emails are sent after the reviewer has had their answer, so the applications board cannot say
that one failed. The audit log gets an EMAIL_FAILED entry, which a reviewer must go and look for. This
is true of every decision email, and an approval can now send several at once.

Saving the application again does not resend it, because the status is already stored. Writing a
message does.

**The owner's answer, 2026-12-24:** show the failure on the board, with a way to send the email again.
Build it after batches C and D of the application review work (#371) and after the shelter's mail
domain is verified with the provider. Until then nearly every email to an applicant fails, so every decision would
show the failure and a second try would fail too.

What guards against a second copy:

- The server resends only when the last email entry for that application is EMAIL_FAILED.
- The button is off while it works.
- The send carries an `Idempotency-Key`. The provider answers a repeated key with its first answer and
  sends nothing again, for 24 hours. After that the button asks first.
- The first decision email must carry the same key, which no send does today. Without it the provider
  cannot recognise the second. The case that matters: an email the provider accepted but confirmed
  after eight seconds is recorded as EMAIL_FAILED, so the button would offer it again.

**Settles when:** the board shows a failed decision email and offers to send it again.
