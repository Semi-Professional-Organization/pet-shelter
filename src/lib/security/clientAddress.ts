import { isIP } from "node:net";
import { headers } from "next/headers";
import { checkRateLimit } from "./rateLimit";
import { checkSharedRateLimit, type SharedRateLimitResult } from "./sharedRateLimit";

/**
 * Rate limiting by caller address, for the auth endpoints that cannot be
 * bounded by anything the caller supplies.
 *
 * Every unauthenticated auth endpoint here was keyed on the submitted email,
 * which is attacker-supplied: walking a shared secret needs only a fresh
 * address per guess, and a password spray never spends a second attempt on any
 * one key. Bounding either requires a key the caller does not choose.
 *
 * Lives in its own module rather than in `rateLimit.ts`, which the open ledger
 * entry originally proposed. `rateLimit.ts` is a pure sliding-window structure
 * with eight action-module consumers and its own standalone suite; importing
 * `next/headers` into it would make a request-scoped concern reachable from
 * every one of them. Composing the two here keeps that module pure and leaves
 * exactly one copy of the header-trust reasoning.
 */

/**
 * Which request header, if any, carries a client address this deployment may
 * believe. Null means "no trustworthy address is available here".
 *
 * A forwarding header is only as honest as the hop that wrote it. Nothing stops
 * a client from sending `x-real-ip` or `x-forwarded-for` itself, so on a
 * deployment with no proxy overwriting them they are simply attacker-supplied
 * input — and an address budget keyed on attacker-supplied input reproduces the
 * defect it was added to fix. This repo ships a `docker-compose.yml` and runs
 * `next start`, so that is a real deployment shape here, not a hypothetical.
 *
 * Hence: believe a header only when something external vouches for it. Vercel's
 * edge overwrites `x-vercel-forwarded-for` on the way in, which is why it is
 * consulted only when actually running on Vercel — a client can send that name
 * too, anywhere else. Any other topology has to say so with
 * `TRUSTED_PROXY_HEADER`, which is the operator asserting that their proxy
 * overwrites that header rather than appending to it.
 */
function trustedAddressHeader(): string | null {
  const configured = process.env.TRUSTED_PROXY_HEADER?.trim().toLowerCase();
  if (configured) return configured;
  if (process.env.VERCEL) return "x-vercel-forwarded-for";
  return null;
}

/**
 * The caller's address when it can be trusted, and null when it cannot.
 *
 * Null is not a bucket. An earlier version returned the string `"unknown"` and
 * limited every unattributable caller together, which on any deployment setting
 * none of these headers made the budget a site-wide cap — twenty sign-ins a
 * minute for every user at once, and one person fumbling a password behind a
 * shared address locking out their colleagues. A limiter that denies service to
 * the people it protects is worse than the gap it was covering.
 *
 * The value is parsed as an IP before it is used as a limiter key. `isIP`
 * rejects anything else, which also bounds the key: without it a caller could
 * send a different multi-kilobyte header per request and grow the limiter's Map
 * without limit.
 */
export async function getClientAddress(): Promise<string | null> {
  const header = trustedAddressHeader();
  if (!header) return null;

  try {
    // Leftmost entry: the hop named above overwrites this header, so the first
    // value is the one it wrote rather than one the client prepended.
    const value = (await headers()).get(header)?.split(",")[0]?.trim();
    return value && isIP(value) ? value : null;
  } catch {
    // No request scope (a direct unit-test call).
    return null;
  }
}

/** The eight groups of an IPv6 address, lower-case and without leading zeros. */
function ipv6Groups(address: string): string[] {
  const compressed = new URL(`http://[${address}]`).hostname.slice(1, -1);
  const [head, tail] = compressed.split("::").map((side) => (side ? side.split(":") : []));
  if (!tail) return head;
  return [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
}

/**
 * The text an address's budget is keyed on.
 *
 * One IPv6 host can use every address in its /64, so the /64 is the key. IPv4 keys on itself, and
 * so does IPv4 carried inside IPv6, as a mapped address (`::ffff:0:0/96`) or behind a NAT64
 * translator (`64:ff9b::/96`), where every client would otherwise share one /64.
 *
 * An address that cannot be read is its own key, because no key would mean no limit.
 *
 * ceiling: a caller holding a /56 has 256 budgets, and one holding a /48 has 65,536. 6to4, Teredo
 * and NAT64 on any other prefix are not unwrapped. The upgrade is a second, larger budget on a
 * shorter prefix, spent beside this one.
 */
export function addressBudgetKey(address: string): string {
  const [unzoned] = address.split("%");
  if (isIP(unzoned) !== 6) return address;

  try {
    const groups = ipv6Groups(unzoned);
    const first96Bits = groups.slice(0, 6).join(":");
    if (first96Bits === "0:0:0:0:0:ffff" || first96Bits === "64:ff9b:0:0:0:0") {
      const [high, low] = groups.slice(6).map((group) => parseInt(group, 16));
      return [high >> 8, high & 255, low >> 8, low & 255].join(".");
    }
    return `${groups.slice(0, 4).join(":")}::/64`;
  } catch {
    return address;
  }
}

type AddressLimit = { limited: false } | { limited: true; retryAfterSeconds: number };

/**
 * Whether this caller's address has exhausted `limit` attempts of `name`.
 *
 * Deliberately not `RateLimitResult | null`. A nullable return puts the
 * "no trusted address" case in the caller's hands at five sites, where reading
 * null as *denied* locks everyone out and reading it as *allowed* is a silent
 * no-op that looks identical to a working limiter. Collapsing it to `limited`
 * makes the untrusted case indistinguishable from an under-budget one at the
 * call site, which is what it should be: not limited, this time.
 *
 * ceiling: where no address can be trusted this never limits anything, and all
 * that remains is the endpoint's per-email budget, if it has one. That is the
 * honest state, because an untrustworthy address cannot bound anything, but a
 * self-hosted deployment has to set `TRUSTED_PROXY_HEADER` to get this
 * protection at all.
 *
 * `shared: true` spends the budget in Postgres (`checkSharedRateLimit`), so every
 * server instance counts it together, and refuses with `unavailable` when that
 * budget cannot be read. Registration uses it.
 *
 * ceiling: without `shared`, `checkRateLimit` is a per-process Map, so on a
 * serverless host each warm instance counts separately and a distributed caller
 * is not bounded. Only registration has moved so far (#213).
 */
export async function checkAddressRateLimit(
  name: string,
  limit: number,
  windowMs: number,
  options?: { shared?: false }
): Promise<AddressLimit>;
export async function checkAddressRateLimit(
  name: string,
  limit: number,
  windowMs: number,
  options: { shared: true }
): Promise<AddressLimit | { limited: true; unavailable: true }>;
export async function checkAddressRateLimit(
  name: string,
  limit: number,
  windowMs: number,
  options: { shared?: boolean } = {}
): Promise<AddressLimit | { limited: true; unavailable: true }> {
  const address = await getClientAddress();
  if (!address) return { limited: false };

  const key = `${name}:ip:${addressBudgetKey(address)}`;
  const result: SharedRateLimitResult = options.shared
    ? await checkSharedRateLimit(key, limit, windowMs)
    : checkRateLimit(key, limit, windowMs);
  if (result.success) return { limited: false };
  return "unavailable" in result
    ? { limited: true, unavailable: true }
    : { limited: true, retryAfterSeconds: result.retryAfterSeconds };
}
