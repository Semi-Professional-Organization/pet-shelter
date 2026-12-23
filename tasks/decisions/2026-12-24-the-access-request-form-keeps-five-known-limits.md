# The access-request form keeps five known limits

**Decided:** 2026-12-23, by the owner (#349)

The public form that asks for staff access grants nothing by itself: a Super Admin decides, and the
emailed link proves the address. #322 listed six limits. The sixth is removed, and five are accepted.

**Removed:** an approved request's invitation greeted the person by the name typed on the public form.
Every staff invitation now opens "Hello," and names nobody but the administrator who sent it.

**Accepted:**

1. **The list holds 25 live requests, and a flood can fill it.** It empties within 7 days, or as a Super
   Admin declines them, and staff can be invited directly meanwhile. A CAPTCHA would be the next step.
2. **Not every request is announced by email.** There is one alert per 10 minutes, and the Members page
   always shows the true list. Staff email has no verified domain yet, so an alert is not relied on.
3. **Response time could in principle tell a known address from a new one.** The slow step runs either
   way, and what is left is smaller than ordinary network delay.
4. **The cap can show, slowly, that an address is already known.** Each attempt costs one of the 25
   places, and it shows only that the address is known, not what it is.
5. **A request can be made in somebody else's name.** Nothing proves the address until the invitation is
   used. A declined one used to block that address for good. It now ends after 31 days
   (`2026-12-24-access-requests-are-deleted-after-31-days.md`), and Invite works on it at any time. An
   approved request whose invitation was never used still behaves this way, with no end date: the person
   who asks again gets the usual reply and nobody is told. A Super Admin has to press Resend, because
   Invite refuses an address that is already invited. See `../open/an-invitation-nobody-uses-keeps-its-row.md`.

**Reopen if** the list is found full, or a person says that they asked and nobody answered.
