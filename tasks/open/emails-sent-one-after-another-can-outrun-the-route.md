# Emails sent one after another can still outrun the route

**Status:** ASSERTED · opened 2026-12-23 · raised by the review of PR #439, read in the code

Each send now gives up after eight seconds (#381). The limit is per send and counted from when that
send starts, so it does not by itself keep a whole route inside its time:

- `src/actions/auth.ts` sends the access request alert to each Super Admin in turn. With two
  recipients and a provider that never answers, the first send records EMAIL_FAILED at eight seconds
  and the second is cut off when the route ends, with neither EMAIL_SENT nor EMAIL_FAILED.
- The photo update emails go out in rounds. A provider that never answers would use the whole of
  that page's sixty seconds and lose the last rounds.
- A send that starts late in a route has less than eight seconds left.

How long a route with no `maxDuration` of its own gets was not measured; ten seconds is a belief.

A second, smaller point from the same review: the timer also covers reading the provider's answer. If
the provider accepts the email and then stalls while answering, the audit log says "No answer from the
email provider" for an email that was sent, and a coordinator who sends it again by hand makes a
duplicate.

**Settles when:** the sends in one route share one deadline taken from that route's budget, with the
budget measured, and a stalled answer after acceptance is recorded as what it is; or a decision
records that the per-send limit is enough.
