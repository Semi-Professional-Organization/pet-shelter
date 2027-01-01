# The privacy notice says nothing about staff access requests

**Status:** open · opened 2026-12-24 · from #346

`src/app/privacy/page.tsx` does not say that the staff sign-in page collects a name, an email and an
optional note from anyone who asks for access, why, or for how long. The facts to state:

- The purpose is to decide who may use the staff area.
- A request that is declined, or that nobody reviews within 7 days, is deleted 31 days after that.
- The audit log keeps the email of everyone who asked, and the name and email of everyone who was
  declined, approved or invited, with no end date (`audit-log-rows-have-no-retention-rule.md`).
- An approved person's name and email also stay on the staff list, even if they never use the invitation
  (`an-invitation-nobody-uses-keeps-its-row.md`).

The page is the shelter's notice under the Personal Data Protection Act 2010, so its wording is the
owner's to approve.

**Settles when:** the owner approves the wording and the page says it.
