import { describe, it, expect, beforeEach, vi } from "vitest";
import { addressBudgetKey, checkAddressRateLimit, getClientAddress } from "@/lib/security/clientAddress";
import { mockRequestHeaders } from "../../setup/nextMocks";

const HEADER = "x-real-ip";
const MINUTE = 60_000;

beforeEach(() => {
  vi.stubEnv("TRUSTED_PROXY_HEADER", HEADER);
});

/** Whether one attempt from `address` is refused by a budget of `limit` a minute. */
async function refused(address: string, limit: number): Promise<boolean> {
  mockRequestHeaders().set(HEADER, address);
  return (await checkAddressRateLimit("probe", limit, MINUTE)).limited;
}

describe("checkAddressRateLimit, one budget per IPv6 /64", () => {
  it("refuses a caller who takes a new host part of one /64 for every attempt", async () => {
    const outcomes: boolean[] = [];
    for (let attempt = 1; attempt <= 50; attempt += 1) {
      const host = attempt.toString(16);
      outcomes.push(await refused(`2001:db8:aa:bb:${host}:${host}:${host}:${host}`, 3));
    }

    expect(outcomes).toEqual([...Array(3).fill(false), ...Array(47).fill(true)]);
  });

  it("gives two /64s a budget each", async () => {
    expect(await refused("2001:db8:aa:1::1", 1)).toBe(false);
    expect(await refused("2001:db8:aa:1::2", 1)).toBe(true);

    expect(await refused("2001:db8:aa:2::1", 1)).toBe(false);
    expect(await refused("2001:db8:aa:2::2", 1)).toBe(true);
  });

  it.each([
    ["IPv6", ["2001:db8::1", "2001:0db8:0:0:0:0:0:1", "2001:DB8::1"]],
    ["IPv4", ["203.0.113.9", "::ffff:203.0.113.9", "::ffff:cb00:7109", "64:ff9b::203.0.113.9"]],
  ])("spends one budget however one %s address is written", async (_family, spellings) => {
    const budget = spellings.length;
    for (const spelling of spellings) expect(await refused(spelling, budget)).toBe(false);
    for (const spelling of spellings) expect(await refused(spelling, budget)).toBe(true);
  });

  it("limits an address with a zone id, on its /64", async () => {
    expect(await refused("fe80::1%eth0", 2)).toBe(false);
    expect(await refused("fe80::2", 2)).toBe(false);
    expect(await refused("fe80::3%eth1", 2)).toBe(true);
  });

  it("draws no budget from a header that is not an address", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(await refused("not-an-address", 1)).toBe(false);
    }
    expect(await getClientAddress()).toBeNull();
  });

  it("leaves getClientAddress returning the address as it was sent", async () => {
    mockRequestHeaders().set(HEADER, "2001:DB8:AA:BB::1");

    expect(await getClientAddress()).toBe("2001:DB8:AA:BB::1");
  });
});

describe("addressBudgetKey", () => {
  it.each([
    // IPv4, however it is carried.
    ["203.0.113.9", "203.0.113.9"],
    ["::ffff:203.0.113.9", "203.0.113.9"],
    ["::FFFF:CB00:7109", "203.0.113.9"],
    ["0:0:0:0:0:ffff:cb00:7109", "203.0.113.9"],
    ["::ffff:0.0.0.0", "0.0.0.0"],
    ["::ffff:255.255.255.255", "255.255.255.255"],
    ["::ffff:203.0.113.9%eth0", "203.0.113.9"],
    ["64:ff9b::203.0.113.9", "203.0.113.9"],
    ["64:ff9b::cb00:7109", "203.0.113.9"],
    // IPv6, on its first 64 bits.
    ["2001:db8:aa:bb:1:2:3:4", "2001:db8:aa:bb::/64"],
    ["2001:0DB8:00AA:00BB::9", "2001:db8:aa:bb::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["1:2:3:4:5:6:7::", "1:2:3:4::/64"],
    ["::2:3:4:5:6:7:8", "0:2:3:4::/64"],
    ["1::3:4:5:6:7:8", "1:0:3:4::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["::", "0:0:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    // Close to a translated IPv4 address, and not one.
    ["::fffe:cb00:7109", "0:0:0:0::/64"],
    ["::ffff:0:cb00:7109", "0:0:0:0::/64"],
    ["64:ff9b:1::cb00:7109", "64:ff9b:1:0::/64"],
    ["64:ff9b::1:cb00:7109", "64:ff9b:0:0::/64"],
    ["2002:cb00:7109::1", "2002:cb00:7109:0::/64"],
  ])("keys %s on %s", (address, key) => {
    expect(addressBudgetKey(address)).toBe(key);
  });

  it.each(["", "not-an-address", "1:2:3", "2001:db8::zz", "::1]/path"])(
    "hands back %j, which it cannot read, instead of throwing",
    (value) => {
      expect(addressBudgetKey(value)).toBe(value);
    }
  );
});
