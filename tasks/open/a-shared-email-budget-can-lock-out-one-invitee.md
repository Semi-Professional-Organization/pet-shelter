# A shared email budget lets anyone keep one address from requesting staff access

**Status:** open · opened 2026-11-05 · restated 2026-12-16 for #322

Found in review of #213. Since #322 there is no invite code: the public staff sign-up form records
an access request, which a Super Admin approves or rejects. The `register:email:` budget (5 a
minute, held in Postgres since #213) now bounds how often one address can file a request, and it
counts every attempt for that address, whoever sends it. So anyone who knows an address can keep
that address from filing a request for a minute at a time, on every server instance, by spending
its 5 attempts each minute, while their own address budget (10 a minute) is never exhausted.

The address budget has the same shape: everyone behind one shared public address (an office NAT,
a carrier's CGNAT) shares one 10-a-minute budget on every instance, so one person on that network
can keep the others from filing requests.

For a shelter this is a nuisance, not a breach: nothing is granted by a request, and the
administrator can invite the person directly through the member screens, which do not use this
budget. Option if it matters: drop the email budget, now that the address budget is shared and
the number of outstanding requests is capped at 25.

**Settles when:** the email budget no longer lets one caller block another address's requests, or
a decision entry records that the nuisance is acceptable.
