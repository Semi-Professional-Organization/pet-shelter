# The test email does not escape its text

**Status:** ASSERTED · opened 2026-12-24 · found by the review of #496, on lines it did not change

`sendTestEmailAction` (`src/actions/settings.ts`) puts the message and the recipient it was given into
the email's HTML as they are. Every template in `src/lib/email.ts` passes such values through
`escapeHtml`. Only staff who may send shelter email can use the action, and each send is in the audit
log with its recipient and subject, but not its message.

Pass both values, and the sender's address, through `escapeHtml`.

**Settles when:** a test sends a message holding markup and the email's HTML shows it as plain text.
