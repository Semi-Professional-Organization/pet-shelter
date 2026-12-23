# An email that cannot be sent logs the mail client's own text

**Status:** ASSERTED · opened 2026-12-23 · found by the review of #496, on lines it did not change

When a send fails before the mail provider answers, `sendRawEmail` (`src/lib/email.ts`) puts the
error's message in the host's log, in the `EMAIL_FAILED` audit entry and in its answer, which the
members screen shows when an invitation is sent, sent again or approved. That text comes from Node's
HTTP client and can quote what it was given, including the request's own settings. A mail key that is
stored wrongly is the case to rule out: every send fails while it is, and the text is kept.

Log, store and answer with the error's name and code (`describeFailureWithoutValues`), or our own fixed words, as
the timeout beside it already does. The test email answers an error its SDK throws in fixed words since
#496, but still shows and stores a refusal in the provider's own words. If a key was ever stored wrongly in production, look for these
entries and replace the key.

**Settles when:** a test makes the client throw an error that quotes the key, and none of the
log line, the audit entry and the members screen's answer holds it.
