# Each email send has a time limit, and a route has none

**Decided:** 2026-12-24, by the owner (#440)

Every send in `src/lib/email.ts` gives up after eight seconds (`EMAIL_SEND_TIMEOUT_MS`). The open question was whether the
sends of one route should also share one deadline taken from that route's budget. They do not. The two
places that could run past their route got their own answer:

- **The access-request alert** goes to five Super Admins at a time, so five of them take eight seconds
  together when the provider never answers, and not forty. Each further five add eight.
- **The photo update** starts no send after 45 seconds (`PHOTO_UPDATE_SEND_WINDOW_MS`). Its page allows
  60. The supporters it did not get to are counted as `notAttempted` in the closing audit entry, which
  used to be lost with the route.

## Why

A shared deadline would touch all 12 send functions and their callers, for routes that mostly send one
email. On documented numbers only the photo update can pass its limit in ordinary use (the other case is
the first under "What this does not fix"):

- Next.js runs `after()` work inside the route's `maxDuration`, or the platform's default, and does not
  retry it.
- Vercel documents a default of 300 seconds with Fluid compute, on every plan (read 2026-12-23). The
  "ten seconds" this repository used to assume was wrong.
- Not established: that this project has Fluid compute on and no other default set. Only the owner can
  read that, in Vercel under Settings, Functions.

## An accepted email is a sent email

Once the provider has answered with a success status, the email is recorded as EMAIL_SENT, even when
the rest of the answer stalls or cannot be read. The entry then carries a note in place of the id.
Calling it failed could lead a coordinator to send a second copy. A refusal whose text stalls keeps its
status code.

## What this does not fix

- An approval that closes more than about 200 applications would pass its page's 60 seconds, at four
  emails a second.
- The supporters counted in `notAttempted` are not written to later. That needs a queue that outlives
  the request. What staff can and cannot do about them is in
  `tasks/open/supporters-a-photo-update-did-not-reach-are-only-counted.md`.
- The three admin pages that set `maxDuration = 60` were left alone. If the default is 300, those lines
  shorten their time. Change them only after the setting has been read.
