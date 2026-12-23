# Access requests are deleted 31 days after they lapse or are declined

**Decided:** 2026-12-23, by the owner (#346)

Reverses two points of `2026-12-16-staff-sign-up-is-a-request-not-an-invite-code.md`: "a rejected
request is kept", and "no retention rule for rejected or lapsed rows". The rest of that entry stands.

- **31 days**, the period volunteer applications have. It runs from the day a request lapsed, which is
  7 days after it was made, or from the day it was declined. After that the address can ask again.
  Before, a declined person never could.
- **The row is deleted, not blanked.** The email is what identifies the person, and a blanked row would
  have to keep it or would serve no purpose. It cannot be undone.
- **What the condition rests on.** The table also holds every staff account. Only a request is ever
  `PENDING` or `REJECTED`: the status control writes only `ACTIVE` and `SUSPENDED`, an invitation
  writes `INVITED`, and no code turns an account back into a request. A status typed by hand in SQL can,
  and leaves the account's old `updatedAt` in place, so the first run would have deleted it. The job
  therefore also skips every row that has ever signed in or been invited, which a request never has.
  What is left is an account with neither recorded, given one of these statuses by hand: a seeded one
  nobody has used, or one made with the old invite code whose owner never used the sign-in form.
  `../open/the-access-request-deletion-has-not-been-seen-running.md` holds a query that finds them.
- **A declined request is dated by `updatedAt`,** because declining is the last write it gets. A later
  write to it, such as a data fix, would keep it longer, not delete it sooner. No migration was needed.
- **One conditional `DELETE`.** PostgreSQL checks the condition again after it has waited for a row, so
  a request renewed or invited meanwhile stays.
- **Its own route and daily job**, public and with no secret, for the reasons in
  `2026-12-23-volunteer-applications-are-stored-or-refused.md`. Separate, so that one failing does not
  stop the other.
- **The audit log keeps its copies:** the email of every request, and the name and email of every
  declined one. No audit row has a retention rule, and that is a wider choice:
  `../open/audit-log-rows-have-no-retention-rule.md`.
