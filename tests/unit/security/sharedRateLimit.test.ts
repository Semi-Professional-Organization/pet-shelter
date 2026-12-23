import { inspect } from "node:util";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import { wireTransaction } from "../../integration/support/prismaDouble";

/**
 * `checkSharedRateLimit` without a server: which path it takes, and that it
 * fails closed (#213). The SQL itself is probed against Postgres in
 * `tests/integration/db/sharedRateLimit.postgres.test.ts`.
 */

const prismaDouble = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
  auditLog: { create: vi.fn(async () => ({})) },
}));

vi.mock("@/lib/server/prisma", () => ({
  prisma: prismaDouble,
  default: prismaDouble,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));

// Real, and watched.
vi.mock("@/lib/scheduleAfterResponse", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scheduleAfterResponse")>();
  return { scheduleAfterResponse: vi.fn(actual.scheduleAfterResponse) };
});

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => requestHeaders.current,
}));

// The access-request reads and writes, doubled at the repository boundary so the order of the
// budget queries and the member lookups can be compared.
vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  unusablePasswordHash: vi.fn(),
  countLiveAccessRequests: vi.fn(),
  findMemberByEmail: vi.fn(),
  createAccessRequest: vi.fn(),
  renewLapsedAccessRequest: vi.fn(),
}));

// Imported inside each test, after the mock, so no real client is built first.
const subject = () => import("@/lib/security/sharedRateLimit");

type Answer = () => Promise<unknown>;
const rows =
  (...found: unknown[]): Answer =>
  async () =>
    found;
const fails =
  (message: string): Answer =>
  () =>
    Promise.reject(new Error(message));

/** The text of one tagged SQL call, with a `?` for each value it bound. */
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");

/** The key digests one double was sent, in call order. */
const digestsSent = (double: typeof prismaDouble.$queryRaw) =>
  double.mock.calls.flatMap((call) => call.slice(1).filter((value) => /^[0-9a-f]{64}$/.test(String(value))));

/** Arms the double. `read` answers whether the budget is spent, `upsert` spends a hit of it. */
function arrangeDatabase({ read = rows(), upsert = rows({ count: 1, retryAfterSeconds: 60 }) }: { read?: Answer; upsert?: Answer }) {
  prismaDouble.$queryRaw.mockReset().mockImplementation((...call: unknown[]) => (sqlOf(call).includes("INSERT") ? upsert() : read()));
  prismaDouble.$executeRaw.mockReset().mockResolvedValue(1);
  prismaDouble.$transaction.mockReset();
  wireTransaction(prismaDouble);
}

describe("checkSharedRateLimit", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "postgresql://unit.test/none");
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.mocked(scheduleAfterResponse).mockClear();
    arrangeDatabase({});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refuses a spent budget with one read each time, and never writes or schedules a sweep", async () => {
    // Every roll would sweep.
    vi.spyOn(Math, "random").mockReturnValue(0);
    arrangeDatabase({ read: rows({ retryAfterSeconds: 23 }), upsert: rows({ count: 6, retryAfterSeconds: 23 }) });
    const { checkSharedRateLimit } = await subject();

    for (let i = 0; i < 20; i++) {
      expect(await checkSharedRateLimit("spent", 5, 60_000)).toEqual({
        success: false,
        remaining: 0,
        retryAfterSeconds: 23,
      });
    }

    const queries = prismaDouble.$queryRaw.mock.calls.map(sqlOf);
    expect(queries).toHaveLength(20);
    expect(queries.filter((sql) => !/^\s*SELECT\b/.test(sql))).toEqual([]);
    expect(prismaDouble.$transaction).not.toHaveBeenCalled();
    expect(prismaDouble.$executeRaw).not.toHaveBeenCalled();
    expect(scheduleAfterResponse).not.toHaveBeenCalled();
  });

  it("refuses a spent budget of one", async () => {
    arrangeDatabase({ read: rows({ retryAfterSeconds: 23 }) });
    const { checkSharedRateLimit } = await subject();

    expect(await checkSharedRateLimit("alert", 1, 600_000)).toEqual({ success: false, remaining: 0, retryAfterSeconds: 23 });
  });

  it("admits with one read, then one transaction holding the statement timeout and the upsert", async () => {
    const { checkSharedRateLimit } = await subject();

    expect((await checkSharedRateLimit("k", 5, 60_000)).success).toBe(true);

    expect(prismaDouble.$queryRaw.mock.calls.map(sqlOf)).toEqual([
      expect.stringMatching(/^\s*SELECT\b/),
      expect.stringMatching(/^\s*INSERT INTO "rate_limit_buckets"/),
    ]);
    expect(prismaDouble.$executeRaw).toHaveBeenCalledOnce();
    const [timeoutCall] = prismaDouble.$executeRaw.mock.calls;
    expect(sqlOf(timeoutCall)).toBe("SELECT set_config('statement_timeout', ?, true)");
    expect(timeoutCall[1]).toBe("3000");

    expect(prismaDouble.$transaction).toHaveBeenCalledOnce();
    const [statements, options] = prismaDouble.$transaction.mock.calls[0];
    expect(statements).toHaveLength(2);
    expect(statements[0]).toBe(prismaDouble.$executeRaw.mock.results[0].value);
    expect(statements[1]).toBe(prismaDouble.$queryRaw.mock.results[1].value);
    expect(options).toEqual({ maxWait: 10_000, timeout: 5_000 });
    // The read had answered before the write was built.
    const [readAt] = prismaDouble.$queryRaw.mock.invocationCallOrder;
    expect(readAt).toBeLessThan(prismaDouble.$executeRaw.mock.invocationCallOrder[0]);
  });

  it("keeps saying 'unavailable' however many times an outage is hit, and recovers at once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { checkSharedRateLimit } = await subject();

    arrangeDatabase({ read: fails("connection refused") });
    for (let i = 0; i < 12; i++) {
      expect(await checkSharedRateLimit("outage", 5, 60_000)).toEqual({ success: false, unavailable: true });
    }

    arrangeDatabase({});
    expect((await checkSharedRateLimit("outage", 5, 60_000)).success).toBe(true);
  });

  it("counts in memory and never queries when no DATABASE_URL is set", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const { checkSharedRateLimit } = await subject();

    for (let i = 0; i < 2; i++) expect((await checkSharedRateLimit("memory-path", 2, 60_000)).success).toBe(true);
    expect((await checkSharedRateLimit("memory-path", 2, 60_000)).success).toBe(false);
    expect(prismaDouble.$queryRaw).not.toHaveBeenCalled();
    expect(prismaDouble.$transaction).not.toHaveBeenCalled();
  });

  it("takes the count from the row the upsert returns, and refuses the hit that lost a race for the last place", async () => {
    const { checkSharedRateLimit } = await subject();

    arrangeDatabase({ upsert: rows({ count: 3, retryAfterSeconds: 41 }) });
    expect(await checkSharedRateLimit("k", 5, 60_000)).toEqual({ success: true, remaining: 2, retryAfterSeconds: 0 });

    // Not spent when it was read, and over the limit by the time this hit was counted.
    arrangeDatabase({ upsert: rows({ count: 6, retryAfterSeconds: 41 }) });
    expect(await checkSharedRateLimit("k", 5, 60_000)).toEqual({ success: false, remaining: 0, retryAfterSeconds: 41 });
  });

  it("never sends the raw key to the database", async () => {
    const { checkSharedRateLimit, rateLimitKeyDigest } = await subject();
    const key = "volunteer:email:victim@example.com";

    await checkSharedRateLimit(key, 5, 60_000);

    // The read, then the upsert.
    expect(digestsSent(prismaDouble.$queryRaw)).toEqual([rateLimitKeyDigest(key), rateLimitKeyDigest(key)]);
    const sent = [...prismaDouble.$queryRaw.mock.calls, ...prismaDouble.$executeRaw.mock.calls];
    expect(JSON.stringify(sent)).not.toContain("victim@example.com");
  });

  it.each<[string, () => void]>([
    ["the read rejects", () => arrangeDatabase({ read: fails("relation does not exist") })],
    ["the read says spent and not for how long", () => arrangeDatabase({ read: rows({ retryAfterSeconds: null }) })],
    ["the upsert rejects", () => arrangeDatabase({ upsert: fails("canceling statement due to statement timeout") })],
    [
      "the transaction rejects",
      () => {
        arrangeDatabase({});
        prismaDouble.$transaction.mockRejectedValue(new Error("Unable to start a transaction in the given time."));
      },
    ],
    ["the upsert returns no row", () => arrangeDatabase({ upsert: rows() })],
    ["the row has no usable count", () => arrangeDatabase({ upsert: rows({ retryAfterSeconds: 60 }) })],
    ["the row's count is null", () => arrangeDatabase({ upsert: rows({ count: null, retryAfterSeconds: 60 }) })],
  ])("refuses, and marks it unavailable, when %s", async (_label, arrange) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { checkSharedRateLimit } = await subject();
    arrange();

    const result = await checkSharedRateLimit("volunteer:email:victim@example.com", 5, 60_000);

    expect(result).toEqual({ success: false, unavailable: true });
    // Logged without the key, which carries the email.
    expect(error).toHaveBeenCalledOnce();
    expect(inspect(error.mock.calls, { depth: null })).not.toContain("victim@example.com");
    // The outage came from the database, not from a method this double lacks.
    expect(error.mock.calls[0][1]).toMatchObject({ name: "Error" });
  });

  it("writes nothing when the read rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    arrangeDatabase({ read: fails("connection refused") });
    const { checkSharedRateLimit } = await subject();

    await checkSharedRateLimit("k", 5, 60_000);

    expect(prismaDouble.$queryRaw).toHaveBeenCalledOnce();
    expect(prismaDouble.$transaction).not.toHaveBeenCalled();
  });

  it("ignores a failed sweep of expired rows", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { checkSharedRateLimit } = await subject();
    prismaDouble.$executeRaw.mockImplementation((...call: unknown[]) =>
      sqlOf(call).startsWith("DELETE") ? Promise.reject(new Error("timeout")) : Promise.resolve(1)
    );

    expect((await checkSharedRateLimit("k", 5, 60_000)).success).toBe(true);
    await expect.poll(() => prismaDouble.$executeRaw.mock.calls.map(sqlOf).filter((sql) => sql.startsWith("DELETE"))).toHaveLength(1);
  });
});

describe("requestAccessAction on the shared address budget", () => {
  const ADDRESS = "203.0.113.9";

  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://unit.test/none");
    vi.stubEnv("TRUSTED_PROXY_HEADER", "x-real-ip");
    requestHeaders.current = new Headers({ "x-real-ip": ADDRESS });
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    arrangeDatabase({});

    // An address that already has a row, whose answer is the ordinary one and which schedules no
    // alert: a scheduled alert would spend a second budget row after the response and blur the
    // query order these cases read. Only `id` is read off the row.
    const store = await import("@/lib/server/memberStore");
    vi.mocked(store.unusablePasswordHash).mockReset().mockResolvedValue("scrypt:unusable");
    vi.mocked(store.countLiveAccessRequests).mockReset().mockResolvedValue(0);
    vi.mocked(store.findMemberByEmail)
      .mockReset()
      .mockResolvedValue({ id: "usr-existing-01" } as Awaited<ReturnType<typeof store.findMemberByEmail>>);
    vi.mocked(store.createAccessRequest).mockReset();
    vi.mocked(store.renewLapsedAccessRequest).mockReset().mockResolvedValue(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const attempt = async (email: string) => {
    const { requestAccessAction } = await import("@/actions/auth");
    return requestAccessAction({ name: "Probe Person", email });
  };

  /** Every member read or write the action made, in call order. */
  const memberStoreCallOrder = async () => {
    const store = await import("@/lib/server/memberStore");
    return [store.countLiveAccessRequests, store.findMemberByEmail, store.createAccessRequest, store.renewLapsedAccessRequest]
      .flatMap((fn) => vi.mocked(fn).mock.invocationCallOrder);
  };

  it.each<[string, { read?: Answer; upsert?: Answer }]>([
    ["read", { read: fails("connection refused") }],
    ["spent", { upsert: fails("canceling statement due to statement timeout") }],
  ])("refuses with 'temporarily unavailable', not 'too many', and starts no countdown, when the budget cannot be %s", async (_step, database) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    arrangeDatabase(database);
    const { ACCESS_REQUEST_UNAVAILABLE_MESSAGE } = await import("@/lib/domain/member");

    const res = await attempt("outage@test.com");

    expect(res).toStrictEqual({ success: false, error: ACCESS_REQUEST_UNAVAILABLE_MESSAGE });
    expect(res.error).toMatch(/temporarily unavailable/i);
    expect(res.error).not.toMatch(/too many/i);
    // An unreadable budget refuses outright: nothing about the address is looked up.
    expect(await memberStoreCallOrder()).toEqual([]);
  });

  it("spends the address budget, and no other, before any member lookup", async () => {
    const { rateLimitKeyDigest } = await subject();
    const { ACCESS_REQUEST_RECEIVED_MESSAGE } = await import("@/lib/domain/member");

    const res = await attempt("one-budget@test.com");

    expect(res).toStrictEqual({ success: true, message: ACCESS_REQUEST_RECEIVED_MESSAGE });
    // The read, then the upsert, of one row.
    const digest = rateLimitKeyDigest(`register:ip:${ADDRESS}`);
    expect(digestsSent(prismaDouble.$queryRaw)).toEqual([digest, digest]);
    const lookups = await memberStoreCallOrder();
    expect(lookups.length).toBeGreaterThan(0);
    expect(Math.max(...prismaDouble.$queryRaw.mock.invocationCallOrder)).toBeLessThan(Math.min(...lookups));
  });

  it("refuses a spent address budget from one read, without looking the email up", async () => {
    const { rateLimitKeyDigest } = await subject();
    arrangeDatabase({ read: rows({ retryAfterSeconds: 37 }) });

    const res = await attempt("fresh-address@test.com");

    expect(res.error).toMatch(/^Too many access requests/);
    expect(res.retryAfterSeconds).toBe(37);
    expect(await memberStoreCallOrder()).toEqual([]);
    expect(prismaDouble.$queryRaw).toHaveBeenCalledOnce();
    expect(digestsSent(prismaDouble.$queryRaw)).toEqual([rateLimitKeyDigest(`register:ip:${ADDRESS}`)]);
    expect(JSON.stringify(prismaDouble.$queryRaw.mock.calls)).not.toContain(ADDRESS);
  });

  it("refuses the request that lost a race for the budget's last place", async () => {
    arrangeDatabase({ upsert: rows({ count: 11, retryAfterSeconds: 23 }) });

    const res = await attempt("late@test.com");

    expect(res.error).toMatch(/^Too many access requests/);
    expect(res.retryAfterSeconds).toBe(23);
    expect(await memberStoreCallOrder()).toEqual([]);
  });
});
