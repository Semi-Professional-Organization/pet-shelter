import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Client } from "pg";
import { mockRequestHeaders } from "../../setup/nextMocks";
import { enableSponsorship } from "../../support/sponsorshipFlag";

// Sponsorship is off unless SPONSORSHIP_ENABLED is "true", and these tests exercise it on.
// The flag-off refusals are pinned in tests/unit/sponsorshipFlag.test.ts.
beforeEach(enableSponsorship);

/**
 * The security fixes on this branch, pinned together.
 *
 * They share a file because they share a failure mode rather than a subject:
 * every one was a guard *present in the source and inert at runtime*, so none
 * of them broke a test when it stopped working. Splitting them across files
 * would put that shared property nowhere.
 *
 * Several cases are written to fail against a specific *wrong* fix, because a
 * rate-limit or TLS assertion that passes either way documents an intention
 * instead of enforcing a behaviour. Each was run against that wrong fix and
 * observed failing:
 *
 *   - "stops a caller who varies the email" fails against
 *     `register:${ip}:${email}` — the composite key that looks like a fix and
 *     throttles nothing, because a narrower key is not a smaller budget.
 *   - "survives pg's own connection-string merge" fails without the `sslmode`
 *     strip, which is the only reason the explicit `ssl` option takes effect.
 *   - "demands verified TLS for [2001:db8::1]" and the private-range cases fail
 *     against the first host test, which classified every IPv6 literal as
 *     internal and every private IPv4 as public. Both directions wrong, and
 *     found by review rather than by the tests written alongside the fix.
 *   - "revokes a deleted seeded administrator in production" fails without the
 *     production guard, because the in-memory seed vouches for `usr-admin-01`
 *     forever.
 *   - the address-budget cases on login, sponsor sign-in and invite redemption
 *     each fail with their budget deleted.
 *
 * The `TRUSTED_PROXY_HEADER` stubbing is not incidental. Where no proxy header
 * is vouched for, the address budgets deliberately do not run at all, and two
 * cases here pin that: a guessed address is worse than none, and a shared
 * bucket for unattributable callers is a site-wide outage waiting to happen.
 */

vi.mock("@/lib/server/memberStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/memberStore")>();
  return {
    ...actual,
    findMemberAuthStateById: vi.fn(),
    // The access-request half, real until section 3 arms it; its mockReset() hands them back.
    unusablePasswordHash: vi.fn(actual.unusablePasswordHash),
    countLiveAccessRequests: vi.fn(actual.countLiveAccessRequests),
    findMemberByEmail: vi.fn(actual.findMemberByEmail),
    createAccessRequest: vi.fn(actual.createAccessRequest),
  };
});

vi.mock("@/lib/server/userStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/userStore")>()),
  findUserById: vi.fn(),
}));

vi.mock("next/server", () => ({ after: vi.fn() }));

const NEON_HOST = "ep-example-123.eu-central-1.aws.neon.tech";

// ---------------------------------------------------------------------------
// 1. Strict TLS
// ---------------------------------------------------------------------------

describe("resolveDatabaseSsl - certificate verification is not optional", () => {
  it("demands a verified certificate for a Neon URL carrying sslmode=require", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    const policy = resolveDatabaseSsl(`postgresql://u:p@${NEON_HOST}/neondb?sslmode=require`);

    expect(policy.ssl).toEqual({ rejectUnauthorized: true });
  });

  it("demands a verified certificate for a hosted URL with no sslmode at all", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    // The case the replaced substring sniff got *most* wrong. `neon.tech`
    // matched, `sslmode=require` did not, so this URL reached `pg` with
    // `rejectUnauthorized: false` genuinely in force.
    const policy = resolveDatabaseSsl(`postgresql://u:p@${NEON_HOST}/neondb`);

    expect(policy.ssl).toEqual({ rejectUnauthorized: true });
  });

  it("encrypts a non-Neon hosted database, which the old sniff left in plaintext", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    // `includes("sslmode=require") || includes("neon.tech")` was false here, so
    // `ssl` was `undefined` and the connection crossed the public internet
    // unencrypted. Worse than unverified TLS, and completely silent.
    const policy = resolveDatabaseSsl("postgresql://u:p@db.managed-postgres.example.com:5432/app");

    expect(policy.ssl).toEqual({ rejectUnauthorized: true });
  });

  it("survives pg's own connection-string merge, which overrides the explicit ssl option", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    const policy = resolveDatabaseSsl(`postgresql://u:p@${NEON_HOST}/neondb?sslmode=require&schema=public`);

    // Asked of `pg` itself rather than simulated. `pg` merges the *parsed*
    // connection string over the explicit config
    // (connection-parameters.js:60), and `pg-connection-string` emits `ssl: {}`
    // for sslmode=require, so without the strip the object below is discarded
    // and this reads `{}`. Constructing a Client resolves that merge without
    // opening a socket.
    const client = new Client({ connectionString: policy.connectionString, ssl: policy.ssl });
    // `connectionParameters` is where pg parks the resolved merge. Real at
    // runtime, absent from pg's published types, hence the cast.
    const resolved = (client as unknown as { connectionParameters: { ssl?: unknown } })
      .connectionParameters.ssl;

    expect(resolved).toEqual({ rejectUnauthorized: true });
    expect(policy.connectionString).not.toContain("sslmode");
    // Everything else about the URL is left alone.
    expect(policy.connectionString).toContain("schema=public");
    expect(policy.connectionString).toContain(NEON_HOST);
  });

  it("leaves a loopback connection exactly as configured", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    const local = "postgresql://postgres:postgrespassword@localhost:5432/pet_shelter?schema=public";
    const policy = resolveDatabaseSsl(local);

    // Byte-identical, so a local Postgres deliberately serving TLS keeps
    // whatever `pg` would have negotiated before this change.
    expect(policy.connectionString).toBe(local);
    expect(policy.ssl).toBeUndefined();
  });

  it("treats a Docker Compose service name as internal", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    // `postgresql://ci:ci@db:5432/ci_db` is the CI shape. A single-label host
    // cannot be a public DNS record, so demanding a public CA there would
    // break CI for no gain.
    expect(resolveDatabaseSsl("postgresql://ci:ci@db:5432/ci_db").ssl).toBeUndefined();
    expect(resolveDatabaseSsl("postgresql://u:p@127.0.0.1:5432/app").ssl).toBeUndefined();
  });

  // The first version of isInternalHost tested `startsWith("127.") ||
  // !includes(".")`. Every case below was wrong under it, and no test caught
  // any of them — review did.
  it.each([
    ["[2001:db8::1]", "a public IPv6 literal, which has no dot and was read as internal"],
    ["127.example.com", "a public name that merely starts with 127."],
    ["[64:ff9b::1]", "an IPv4-mapped public IPv6 address"],
  ])("demands verified TLS for %s — %s", async (host) => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    expect(resolveDatabaseSsl(`postgresql://u:p@${host}:5432/app`).ssl).toEqual({
      rejectUnauthorized: true,
    });
  });

  it.each([
    ["10.0.1.5", "RFC 1918 /8"],
    ["192.168.1.9", "RFC 1918 /16"],
    ["172.20.0.5", "RFC 1918 /12"],
    ["169.254.10.2", "link-local"],
    ["[::1]", "IPv6 loopback"],
    ["[fd12:3456::1]", "IPv6 unique-local"],
    ["[fe80::1]", "IPv6 link-local"],
    ["postgres.default.svc.cluster.local", "a Kubernetes service name"],
    ["db.internal", "a reserved private suffix"],
  ])("leaves %s alone — %s", async (host) => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    // Forcing a publicly-trusted certificate onto a private network breaks
    // every one of these at handshake, for connections that worked before.
    expect(resolveDatabaseSsl(`postgresql://u:p@${host}:5432/app`).ssl).toBeUndefined();
  });

  it("honours an explicit sslmode=disable rather than overriding it silently", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    const explicit = "postgresql://u:p@db.managed-postgres.example.com:5432/app?sslmode=disable";
    const policy = resolveDatabaseSsl(explicit);

    expect(policy.ssl).toBeUndefined();
    expect(policy.connectionString).toBe(explicit);
  });

  it("does not honour sslmode=no-verify, which is the defect being removed", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    const policy = resolveDatabaseSsl(`postgresql://u:p@${NEON_HOST}/neondb?sslmode=no-verify`);

    expect(policy.ssl).toEqual({ rejectUnauthorized: true });
    expect(policy.connectionString).not.toContain("sslmode");
  });

  it("fails closed on a connection string it cannot parse", async () => {
    const { resolveDatabaseSsl } = await import("@/lib/server/databaseSsl");

    expect(resolveDatabaseSsl("not a url").ssl).toEqual({ rejectUnauthorized: true });
  });
});

// ---------------------------------------------------------------------------
// 2. Session revocation in the DAL
// ---------------------------------------------------------------------------

describe("getVerifiedSession - an account that no longer exists is not authenticated", () => {
  const DELETED = {
    id: "usr-deleted-01",
    email: "gone@hopeforstrays.org",
    name: "Former Staffer",
    role: "SUPER_ADMIN" as const,
  };

  async function signIn(user: { id: string; email: string; name: string; role: "SUPER_ADMIN" }) {
    const { setSessionCookie } = await import("@/lib/security/session");
    await setSessionCookie(user);
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects a session whose staff row was deleted from a reachable database", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { findUserById } = await import("@/lib/server/userStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    await signIn(DELETED);
    // Reachable database, no row, and no in-memory account either: the member
    // was deleted. Previously this returned the cookie's own claims, so a
    // deleted SUPER_ADMIN kept every capability for the cookie's full 24 hours.
    vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
    vi.mocked(findUserById).mockResolvedValue(null);

    await expect(getVerifiedSession()).resolves.toBeNull();
  });

  it("denies the deleted administrator every permission, not merely the session", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { findUserById } = await import("@/lib/server/userStore");
    const { canCurrentUser, requirePermission } = await import("@/lib/security/dal");
    const { PERMISSIONS } = await import("@/lib/security/permissions");
    const { UnauthorizedError } = await import("@/lib/security/rbac");

    await signIn(DELETED);
    vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
    vi.mocked(findUserById).mockResolvedValue(null);

    await expect(canCurrentUser(PERMISSIONS.MANAGE_MEMBERS)).resolves.toBe(false);
    await expect(requirePermission(PERMISSIONS.MANAGE_MEMBERS)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("keeps a seeded demo login working when the database has no row for it", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { findUserById } = await import("@/lib/server/userStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    await signIn({ ...DELETED, id: "usr-admin-01", email: "admin@hopeforstrays.org" });
    // Reachable but unseeded database. The in-memory store still vouches for
    // this id, which is the whole reason the null-row fallback existed and the
    // reason it was narrowed rather than deleted.
    vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
    vi.mocked(findUserById).mockResolvedValue({
      id: "usr-admin-01",
      email: "admin@hopeforstrays.org",
      name: "Dr. Sarah Tan",
      passwordHash: "scrypt:unused",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const session = await getVerifiedSession();

    expect(session?.id).toBe("usr-admin-01");
    expect(session?.role).toBe("SUPER_ADMIN");
  });

  it("rejects a fallback account that is suspended rather than merely absent", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { findUserById } = await import("@/lib/server/userStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    await signIn(DELETED);
    vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
    vi.mocked(findUserById).mockResolvedValue({
      id: DELETED.id,
      email: DELETED.email,
      name: DELETED.name,
      passwordHash: "scrypt:unused",
      role: "SUPER_ADMIN",
      status: "SUSPENDED",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await expect(getVerifiedSession()).resolves.toBeNull();
  });

  it("still rejects a suspended row, which was already correct and must stay so", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    await signIn(DELETED);
    vi.mocked(findMemberAuthStateById).mockResolvedValue({
      role: "SUPER_ADMIN",
      status: "SUSPENDED",
      name: DELETED.name,
      email: DELETED.email,
    });

    await expect(getVerifiedSession()).resolves.toBeNull();
  });

  // An access request is a users row too (#322), with the STAFF role on it. A cookie naming
  // that id, however it was obtained, must buy nothing: STAFF reads applicants' personal data,
  // so a gate that listed the statuses it refuses instead of the one it admits would hand that
  // to anyone who filled in the public form.
  it.each(["PENDING", "REJECTED"] as const)(
    "rejects a session whose row is an access request in status %s",
    async (status) => {
      const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
      const { getVerifiedSession, canCurrentUser } = await import("@/lib/security/dal");
      const { PERMISSIONS } = await import("@/lib/security/permissions");

      await signIn(DELETED);
      vi.mocked(findMemberAuthStateById).mockResolvedValue({
        role: "STAFF",
        status,
        name: "Public Requester",
        email: "requester@example.com",
      });

      await expect(getVerifiedSession()).resolves.toBeNull();
      await expect(canCurrentUser(PERMISSIONS.VIEW_APPLICATIONS)).resolves.toBe(false);
    }
  );

  it.each(["PENDING", "REJECTED"] as const)(
    "rejects a fallback account whose status is %s",
    async (status) => {
      const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
      const { findUserById } = await import("@/lib/server/userStore");
      const { getVerifiedSession } = await import("@/lib/security/dal");

      await signIn(DELETED);
      vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
      vi.mocked(findUserById).mockResolvedValue({
        id: DELETED.id,
        email: DELETED.email,
        name: DELETED.name,
        passwordHash: "scrypt:unused",
        role: "STAFF",
        status,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });

      await expect(getVerifiedSession()).resolves.toBeNull();
    }
  );

  it("revokes a deleted seeded administrator in production, where the in-memory seed still vouches for it", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { findUserById } = await import("@/lib/server/userStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    vi.stubEnv("NODE_ENV", "production");
    await signIn({ ...DELETED, id: "usr-admin-01", email: "admin@hopeforstrays.org" });
    vi.mocked(findMemberAuthStateById).mockResolvedValue(null);
    // The real userStore answers this from its hardcoded seed, so the first
    // version of the fix returned a full SUPER_ADMIN session for an account
    // deleted from production — closing the hole everywhere except the five
    // ids that matter most. Mocked to the seed's own answer to prove the
    // production guard, not the mock, is what refuses.
    vi.mocked(findUserById).mockResolvedValue({
      id: "usr-admin-01",
      email: "admin@hopeforstrays.org",
      name: "Dr. Sarah Tan",
      passwordHash: "scrypt:seeded",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await expect(getVerifiedSession()).resolves.toBeNull();
    // The seed is never even consulted in production.
    expect(vi.mocked(findUserById)).not.toHaveBeenCalled();
  });

  it("still falls back to the cookie when the database is unreachable", async () => {
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    const { getVerifiedSession } = await import("@/lib/security/dal");

    await signIn(DELETED);
    // The deliberate trade documented on readVerifiedSession: a transient
    // outage must not sign every administrator out. Pinned so that hardening
    // the deleted-row case above cannot quietly convert this into fail-closed
    // without someone choosing to.
    vi.mocked(findMemberAuthStateById).mockRejectedValue(new Error("ECONNREFUSED"));

    const session = await getVerifiedSession();

    expect(session?.id).toBe(DELETED.id);
  });
});

// ---------------------------------------------------------------------------
// 3. Registration rate limiting, per address
// ---------------------------------------------------------------------------

describe("requestAccessAction - an address budget the email cannot reset", () => {
  /** What the form says to every request that clears both budgets. */
  const RECEIVED = "RECEIVED";

  beforeEach(async () => {
    // The operator asserting that their proxy overwrites this header. Without
    // it the address is untrusted and the budget deliberately does not run —
    // see `getClientAddress`. Set here rather than assumed, because the header
    // being believed is a configuration decision, not a default.
    vi.stubEnv("TRUSTED_PROXY_HEADER", "x-real-ip");

    // Every request that clears the budgets is recorded as a new one. `after` is doubled at
    // the top of this file, so the Super Admin alert it schedules never runs. Only `id` is
    // read off the created row.
    const store = await import("@/lib/server/memberStore");
    vi.mocked(store.unusablePasswordHash).mockResolvedValue("scrypt:unusable");
    vi.mocked(store.countLiveAccessRequests).mockResolvedValue(0);
    vi.mocked(store.findMemberByEmail).mockResolvedValue(null);
    vi.mocked(store.createAccessRequest).mockResolvedValue(
      { id: "usr-request-01" } as Awaited<ReturnType<typeof store.createAccessRequest>>
    );
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    const store = await import("@/lib/server/memberStore");
    for (const fn of [
      store.unusablePasswordHash,
      store.countLiveAccessRequests,
      store.findMemberByEmail,
      store.createAccessRequest,
    ]) {
      vi.mocked(fn).mockReset();
    }
  });

  function requestAccess(email: string): Promise<string> {
    return import("@/actions/auth").then(async ({ requestAccessAction }) => {
      const result = await requestAccessAction({ name: "Brute Forcer", email });
      return result.success ? RECEIVED : (result.error ?? "");
    });
  }

  it("does not run at all when no proxy header is trusted", async () => {
    vi.unstubAllEnvs();
    mockRequestHeaders().set("x-real-ip", "203.0.113.9");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      outcomes.push(await requestAccess(`guess-${attempt}@example.com`));
    }

    // An untrusted header is attacker-supplied input, and a budget keyed on
    // attacker-supplied input is the defect this suite exists to prevent. The
    // honest answer is no address budget, not a guessed one — and above all not
    // the shared "unknown" bucket an earlier version used, which capped the
    // whole shelter at ten registrations a minute.
    expect(outcomes.every((outcome) => outcome === RECEIVED)).toBe(true);
  });

  it("stops a caller who varies the email on every request", async () => {
    mockRequestHeaders().set("x-real-ip", "203.0.113.9");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      outcomes.push(await requestAccess(`guess-${attempt}@example.com`));
    }

    // The discriminating assertion. Keyed on the email — or on the composite
    // `register:${ip}:${email}` — every one of these twelve requests carries a
    // brand-new key and draws a brand-new budget, so all twelve are recorded
    // and the limiter never fires. Only a key with no attacker-supplied
    // component stops this.
    const throttled = outcomes.filter((outcome) => outcome.startsWith("Too many access requests"));

    expect(throttled.length).toBeGreaterThan(0);
    expect(outcomes.slice(0, 10).every((outcome) => outcome === RECEIVED)).toBe(true);
    expect(outcomes[11]).toMatch(/^Too many access requests/);
  });

  it("gives a different address its own budget", async () => {
    mockRequestHeaders().set("x-real-ip", "203.0.113.9");
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await requestAccess(`guess-${attempt}@example.com`);
    }

    mockRequestHeaders().set("x-real-ip", "198.51.100.4");
    const fromElsewhere = await requestAccess("someone@example.com");

    // A limiter that throttled every address once any address misbehaved would
    // be a denial-of-service handed to the attacker.
    expect(fromElsewhere).toBe(RECEIVED);
  });

  it("keeps the per-email budget, so one address cannot be hammered from many", async () => {
    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      // A different source address each time, so only the email budget can fire.
      mockRequestHeaders().set("x-real-ip", `198.51.100.${attempt}`);
      outcomes.push(await requestAccess("victim@hopeforstrays.org"));
    }

    expect(outcomes[6]).toMatch(/^Too many access requests/);
  });

  it("reads only the configured header, ignoring one the client also sent", async () => {
    // `x-forwarded-for` is appended to by each hop, so a client that sends its
    // own puts an attacker-chosen value leftmost. Only the header the operator
    // vouched for is read, so varying that one buys the caller nothing.
    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      mockRequestHeaders().set("x-real-ip", "203.0.113.9");
      mockRequestHeaders().set("x-forwarded-for", `192.0.2.${attempt}, 203.0.113.9`);
      outcomes.push(await requestAccess(`guess-${attempt}@example.com`));
    }

    expect(outcomes[11]).toMatch(/^Too many access requests/);
  });

  it("takes the leftmost entry, which the trusted hop wrote", async () => {
    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      mockRequestHeaders().set("x-real-ip", `203.0.113.77, 10.0.0.${attempt}`);
      outcomes.push(await requestAccess(`guess-${attempt}@example.com`));
    }

    expect(outcomes[11]).toMatch(/^Too many access requests/);
  });

  it("refuses a header value that is not an address, rather than keying on it", async () => {
    // Unvalidated, this becomes a limiter Map key. A caller sending a different
    // multi-kilobyte value per request would grow that Map without bound, which
    // is a cheap memory vector rather than a rate limit.
    const junk = "x".repeat(8192);

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      mockRequestHeaders().set("x-real-ip", `${junk}${attempt}`);
      outcomes.push(await requestAccess(`guess-${attempt}@example.com`));
    }

    // Not an address, so no address budget — and, critically, no key either.
    expect(outcomes.every((outcome) => outcome === RECEIVED)).toBe(true);
  });
});

describe("loginAction - the same address budget, against password spraying", () => {
  beforeEach(() => {
    vi.stubEnv("TRUSTED_PROXY_HEADER", "x-real-ip");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function login(email: string) {
    return import("@/actions/auth").then(({ loginAction }) =>
      loginAction({ email, password: "not-the-password" })
    );
  }

  it("stops one address trying a password against many accounts in turn", async () => {
    mockRequestHeaders().set("x-real-ip", "203.0.113.42");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 22; attempt += 1) {
      // A different account each time, so `login:${email}` never sees a second
      // attempt and never fires. This is the spray the email key cannot see.
      const result = await login(`victim-${attempt}@hopeforstrays.org`);
      outcomes.push(result.error ?? "SUCCESS");
    }

    expect(outcomes.slice(0, 20).every((message) => message.includes("Invalid staff email"))).toBe(true);
    expect(outcomes[21]).toMatch(/^Too many login attempts/);
  });

  it("keeps the per-account budget for a single account attacked from many addresses", async () => {
    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      mockRequestHeaders().set("x-real-ip", `198.51.100.${attempt}`);
      const result = await login("victim@hopeforstrays.org");
      outcomes.push(result.error ?? "SUCCESS");
    }

    expect(outcomes[6]).toMatch(/^Too many login attempts/);
  });

  it("gives a different address its own budget", async () => {
    mockRequestHeaders().set("x-real-ip", "203.0.113.42");
    for (let attempt = 0; attempt < 22; attempt += 1) {
      await login(`victim-${attempt}@hopeforstrays.org`);
    }

    mockRequestHeaders().set("x-real-ip", "198.51.100.7");
    const fromElsewhere = await login("someone@hopeforstrays.org");

    expect(fromElsewhere.error).toContain("Invalid staff email");
  });
});

// ---------------------------------------------------------------------------
// 3b. The same budget on the three sibling endpoints
// ---------------------------------------------------------------------------

describe("the other unauthenticated auth endpoints spend an address budget too", () => {
  beforeEach(() => {
    vi.stubEnv("TRUSTED_PROXY_HEADER", "x-real-ip");
    mockRequestHeaders().set("x-real-ip", "203.0.113.55");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("bounds sponsor sign-in attempts that walk the address list", async () => {
    const { sponsorLoginAction } = await import("@/actions/sponsors");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 22; attempt += 1) {
      // A different sponsor each time, so `sponsor-login:${email}` never sees a
      // second attempt and never fires. This is the spray it cannot see.
      const result = await sponsorLoginAction({
        email: `sponsor-${attempt}@example.com`,
        password: "not-the-password",
      });
      outcomes.push(result.error ?? "SUCCESS");
    }

    expect(outcomes[21]).toMatch(/^Too many sign-in attempts/);
    expect(outcomes[0]).not.toMatch(/^Too many sign-in attempts/);
  });

  it("bounds invite-token redemption, where the token is the credential", async () => {
    const { acceptInvitation } = await import("@/actions/members");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 17; attempt += 1) {
      // Varying the email resets `accept-invite:${email}` every time, so
      // without an address budget the emailed token is enumerable.
      const result = await acceptInvitation({
        email: `invitee-${attempt}@hopeforstrays.org`,
        token: `guessed-token-${attempt}`,
        password: "a-new-password",
        confirmPassword: "a-new-password",
      });
      outcomes.push(result.success ? "SUCCESS" : (result.error ?? ""));
    }

    expect(outcomes[16]).toMatch(/^Too many attempts/);
    expect(outcomes[0]).not.toMatch(/^Too many attempts/);
  });

  it("bounds sponsor registration attempts from one address", async () => {
    const { registerSponsorAction } = await import("@/actions/sponsors");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const result = await registerSponsorAction({
        name: "Brute Forcer",
        email: `sponsor-${attempt}@example.com`,
        password: "correct-horse-battery",
        receiptNumber: `HFS-DON-202608-${String(attempt).padStart(4, "0")}`,
      });
      outcomes.push(result.error ?? "SUCCESS");
    }

    expect(outcomes[11]).toMatch(/^Too many registration attempts/);
  });

  it("leaves all three unlimited when no proxy header is trusted", async () => {
    vi.unstubAllEnvs();
    const { sponsorLoginAction } = await import("@/actions/sponsors");

    const outcomes: string[] = [];
    for (let attempt = 0; attempt < 22; attempt += 1) {
      const result = await sponsorLoginAction({
        email: `sponsor-${attempt}@example.com`,
        password: "not-the-password",
      });
      outcomes.push(result.error ?? "SUCCESS");
    }

    // Same trade as requestAccessAction: an untrusted address bounds nothing, and a
    // shared bucket would cap every sponsor at once.
    expect(outcomes.every((message) => !message.startsWith("Too many"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. Audit writes survive a serverless freeze
// ---------------------------------------------------------------------------

describe("recordAuditLog - the write is registered with the request lifetime", () => {
  const ENTRY = {
    actorId: "usr-admin-01",
    actorEmail: "admin@hopeforstrays.org",
    actorRole: "SUPER_ADMIN",
    action: "AUTH_LOGIN_SUCCESS",
    entity: "Auth",
    entityId: "usr-admin-01",
  };

  it("hands the pending write to after(), which is what keeps the invocation alive", async () => {
    const { after } = await import("next/server");
    const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

    vi.mocked(after).mockClear();
    recordAuditLog(ENTRY);

    // Without this the promise is owned by nobody. A serverless host freezes
    // the invocation as soon as the response is sent, and the audit row is
    // lost in production only — where no test runs.
    expect(vi.mocked(after)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(after).mock.calls[0][0]).toBeInstanceOf(Promise);

    await flushAuditLogWrites();
  });

  it("records the entry anyway when there is no request scope to extend", async () => {
    const { after } = await import("next/server");
    const { recordAuditLog, getAuditLogs, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

    vi.mocked(after).mockImplementationOnce(() => {
      throw new Error("`after` was called outside a request scope.");
    });

    // recordAuditLog runs in unit tests, seed scripts and module init as well
    // as in request handlers. An unguarded after() would turn every one of
    // those call sites into a throw.
    expect(() => recordAuditLog(ENTRY)).not.toThrow();
    expect(getAuditLogs(1)[0]?.action).toBe("AUTH_LOGIN_SUCCESS");

    await flushAuditLogWrites();
  });

  it("really does throw outside a request scope, which is why the guard exists", async () => {
    // Measured against the real implementation rather than the mock above, so
    // this stays honest if Next ever makes after() a no-op out of scope. If it
    // does, this test fails and the guard can be simplified on evidence.
    const actual = await vi.importActual<typeof import("next/server")>("next/server");

    expect(() => actual.after(() => {})).toThrow(/outside a request scope/);
  });
});
