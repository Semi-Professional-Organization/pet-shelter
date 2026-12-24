# An IPv6 address budget is keyed on the /64

**Decided:** 2026-12-23 (#284)

Every budget on a network address used the whole address as its key. One IPv6 host can normally use
every address in its /64, so a caller could take a new one for each attempt and never spend a second
try on any key. One address written two ways (`2001:db8::1` and `2001:0DB8:0:0:0:0:0:1`) also drew
two budgets.

`addressBudgetKey` in `src/lib/security/clientAddress.ts` now builds the key:

- **IPv6 is its /64, in one spelling.** This covers every address budget: staff access requests,
  staff and sponsor sign-in, sponsor sign-up, invitation redemption, adoption applications and
  tracking, and volunteer applications (merged while this was in review).
- **IPv4 is unchanged.** So is IPv4 carried inside IPv6, either as a mapped address
  (`::ffff:203.0.113.9`) or behind a NAT64 translator (`64:ff9b::/96`). Everyone behind such a
  translator would otherwise share one /64.
- **A zone id (`fe80::1%eth0`) is dropped, and the /64 is used.** "No key" would mean "no limit".
- **An address the code cannot read is its own key**, never no key.

## Why not a shorter prefix

A home, a phone and a server usually hold one /64 each, so a /64 is close to one caller. A /56 or a
/48 stops more rotation, but puts a small provider, a campus or an office on one budget, where one
person can use it up for the rest.

## What it does not stop

- A customer whose provider hands out a /56 has 256 budgets. One with a /48 has 65,536.
- 6to4, Teredo and NAT64 on any other prefix are not unwrapped, so those callers are keyed on the
  /64 of the tunnel address.

If this ever matters, spend a second, larger budget on a shorter prefix beside this one.

## How it reaches production

On 2026-12-23 `pet-shelter-phi.vercel.app` had two A records and no AAAA record, so a browser could
not reach it over IPv6 and the rotation was not possible there. Two things were not observed: whether
every hostname that serves the site is the same, and how Vercel writes an IPv6 address in
`x-vercel-forwarded-for`. It was fixed anyway, because the app can be hosted elsewhere with
`TRUSTED_PROXY_HEADER` set, and the platform may add IPv6 without telling us.

IPv6 budgets reset once when this deploys, because their keys change. IPv4 budgets do not.

Reversible: key on the address again. That resets IPv6 budgets once more and changes nothing else.
