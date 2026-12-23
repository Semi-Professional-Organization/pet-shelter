# Access requests have no email budget

**Decided:** 2026-12-23, by the owner (#283)

The public staff access-request form had two shared rate limits: 10 requests a minute for one network
address, and 5 a minute for one email. The email limit is gone. This supersedes "5 a minute per
email" in `2026-12-16-staff-sign-up-is-a-request-not-an-invite-code.md`, and the entry it left open
under "The per-email lockout stays open". That decision is left as written.

## Why

**It could be turned on the person it named.** The email limit counted every attempt for an address,
whoever sent it. Anyone who knew an address could send five requests a minute for it and have its
owner told "too many requests", on every server, while staying inside their own limit.

**It protected nothing the other two limits do not.** A request sends no email to the address typed.
A repeat for an address that already has a request waiting changes nothing. The network-address limit bounds
one caller, and at most 25 requests wait at once. Somebody with many network addresses avoided the
email limit by changing the email.

It also settles #348: no test checked that this limit was keyed on the trimmed, lower-case email. The
key no longer exists.

## What this does not fix

**Filing first in somebody else's name.** If a stranger files a request for an address before its
owner does, the owner's own request changes nothing and alerts nobody, yet gets the ordinary
"received" reply. That lasts while the stranger's request waits, up to 7 days, and for good once it
is rejected, until an administrator invites the address directly. It is item 5 in
`tasks/open/the-public-access-request-form-has-known-limits.md`.

**One network address shared by many people.** Everyone behind one public address (an office, a
mobile carrier) shares the 10 a minute, so one of them can use it up for the others. This is a
nuisance, not a breach: a request grants nothing, and an administrator can invite the person from the
Members page, which does not use this limit.

**A deployment with no trusted address.** Where neither Vercel nor `TRUSTED_PROXY_HEADER` vouches for
the caller's address, the form now has no rate limit, only the cap of 25. The email limit ran there,
but changing the email avoided it.

## Not chosen

- **One limit on network address and email together.** Each new email would open a new budget, so it
  bounds almost nothing and costs one more write.
- **Keeping it and accepting the nuisance.** Nothing was gained by keeping it.

Reversible: restore the check from the commit that removed it.
