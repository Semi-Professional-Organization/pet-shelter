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

## Nothing tests that this budget is keyed on the normalised address

Folded in on 2026-12-23 from `the-per-email-budget-normalisation-is-untested.md` (#348), because
dropping the budget would make it moot. `requestAccessAction` in `src/actions/auth.ts` keys the
budget on the address after trimming and lower-casing it. No test sends one address with different
letter case or padding: a probe that keyed the budget on the address as typed passed all 123 tests
in the five auth-related unit files. A refactor that did the same would let anyone draw a fresh
budget by writing the address as `Victim@x` or `VICTIM@x`, and nothing would fail.

Fix sketch: in `tests/unit/security/authSessionDal.test.ts`, "keeps the per-email budget", vary the
case and padding of the address on each of the seven attempts and keep the expectation that the
seventh is refused.

**Settles when:** the email budget is dropped, which settles both halves. Or it stays, a decision
entry records that the nuisance is acceptable (or one caller can no longer block another address's
requests), and a test fails when its key is built from the address as typed.
