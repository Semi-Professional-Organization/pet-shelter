import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loginAction, requestAccessAction, logoutAction, getCurrentUserAction } from "@/actions/auth";
import { resetUserStore } from "@/lib/server/userStore";
import {
  countLiveAccessRequests,
  createAccessRequest,
  findMemberByEmail,
  listActiveSuperAdminEmails,
  renewLapsedAccessRequest,
  unusablePasswordHash,
} from "@/lib/server/memberStore";
import { checkSharedRateLimit } from "@/lib/security/sharedRateLimit";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import { sendAccessRequestAlertEmail } from "@/lib/email";
import { getAuditLogs } from "@/lib/domain/auditLog";
import {
  ACCESS_REQUEST_RECEIVED_MESSAGE,
  ACCESS_REQUEST_UNAVAILABLE_MESSAGE,
  ACCESS_REQUESTS_FULL_MESSAGE,
  type MemberRecord,
} from "@/lib/domain/member";
import type { UserStatus } from "@/lib/security/permissions";
import { ROLES } from "@/lib/security/rbac";

// Mock Next.js next/headers cookies store
const cookieStore = new Map<string, { name: string; value: string; [key: string]: unknown }>();

vi.mock("next/headers", () => {
  return {
    cookies: async () => ({
      get: (name: string) => cookieStore.get(name),
      set: (name: string, value: string, options: Record<string, unknown>) => {
        if (options?.maxAge === 0) {
          cookieStore.delete(name);
        } else {
          cookieStore.set(name, { name, value, ...options });
        }
      },
      delete: (name: string) => cookieStore.delete(name),
    }),
  };
});

// The access-request half of memberStore, doubled at the repository boundary. Everything else in
// the module stays real, so loginAction below still stamps `recordLogin` exactly as it did.
vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  unusablePasswordHash: vi.fn(),
  countLiveAccessRequests: vi.fn(),
  findMemberByEmail: vi.fn(),
  createAccessRequest: vi.fn(),
  renewLapsedAccessRequest: vi.fn(),
  listActiveSuperAdminEmails: vi.fn(),
}));

// Pass-through spies: the real budgets run, and a test can see whether they were spent at all.
vi.mock("@/lib/security/sharedRateLimit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/sharedRateLimit")>();
  return { ...actual, checkSharedRateLimit: vi.fn(actual.checkSharedRateLimit) };
});
vi.mock("@/lib/security/clientAddress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/clientAddress")>();
  return { ...actual, checkAddressRateLimit: vi.fn(actual.checkAddressRateLimit) };
});

// Captured rather than run, so a test decides whether and when the deferred alert executes.
vi.mock("@/lib/scheduleAfterResponse", () => ({ scheduleAfterResponse: vi.fn() }));

vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendAccessRequestAlertEmail: vi.fn(),
}));

describe("Authentication Server Actions (Native Login & Access Requests)", () => {
  beforeEach(async () => {
    cookieStore.clear();
    await resetUserStore();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("loginAction", () => {
    it("should successfully log in with valid demo credentials and set session cookie", async () => {
      const response = await loginAction({
        email: "admin@hopeforstrays.org",
        password: "admin123",
      });

      expect(response.success).toBe(true);
      expect(response.user).toBeDefined();
      expect(response.user?.email).toBe("admin@hopeforstrays.org");
      expect(response.user?.role).toBe(ROLES.SUPER_ADMIN);

      // Verify cookie was set
      const sessionCookie = cookieStore.get("hope_shelter_session");
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie?.value).toMatch(/\./); // base64.signature
    });

    it("should log a coordinator in with their own password hash", async () => {
      const response = await loginAction({
        email: "coordinator@hopeforstrays.org",
        password: "coord123",
      });

      expect(response.success).toBe(true);
      expect(response.user?.role).toBe(ROLES.VOLUNTEER_COORDINATOR);
    });

    it("must NOT accept the removed universal master password for an existing user", async () => {
      // Regression: loginAction previously OR-ed `password === "1234"` into the
      // scrypt check, so that PIN authenticated as any user, including ADMIN.
      const response = await loginAction({
        email: "coordinator@hopeforstrays.org",
        password: "1234",
      });

      expect(response.success).toBe(false);
      expect(response.user).toBeUndefined();
      expect(response.error).toMatch(/Invalid staff email or password/i);
      expect(cookieStore.get("hope_shelter_session")).toBeUndefined();
    });

    it("must NOT accept the removed master password for the ADMIN account", async () => {
      const response = await loginAction({
        email: "admin@hopeforstrays.org",
        password: "1234",
      });

      expect(response.success).toBe(false);
      expect(cookieStore.get("hope_shelter_session")).toBeUndefined();
    });

    it("should reject login with wrong password", async () => {
      const response = await loginAction({
        email: "staff@hopeforstrays.org",
        password: "wrong-password-999",
      });

      expect(response.success).toBe(false);
      expect(response.error).toMatch(/Invalid staff email or password/i);
      expect(cookieStore.get("hope_shelter_session")).toBeUndefined();
    });

    it("should reject login for non-existent email", async () => {
      const response = await loginAction({
        email: "nobody@unknown.com",
        password: "somepassword",
      });

      expect(response.success).toBe(false);
      expect(response.error).toMatch(/Invalid staff email or password/i);
    });

    it("should enforce rate limiting on repeated failed login attempts", async () => {
      const email = "bruteforce@target.com";

      // 5 failed attempts
      for (let i = 0; i < 5; i++) {
        await loginAction({ email, password: `wrong-${i}` });
      }

      // 6th attempt should be blocked by rate limiter
      const blockedRes = await loginAction({ email, password: "attempt-6" });
      expect(blockedRes.success).toBe(false);
      expect(blockedRes.error).toMatch(/Too many login attempts/i);
      expect(blockedRes.retryAfterSeconds).toBeGreaterThan(0);
    });
  });

  /**
   * Public staff sign-up records an access request and nothing more (#322).
   *
   * The registerAction cases that stood here are gone with the action: there is no invite code
   * to check, no role to request and no password to choose, and nobody is signed in. What
   * replaces them is the property the public form now has to keep: every accepted request gets
   * one answer, whatever the address already is, so the form cannot be used to test which
   * addresses belong to shelter staff.
   */
  describe("requestAccessAction", () => {
    const NOW = new Date("2026-12-16T09:00:00.000Z");
    const DAY_MS = 24 * 60 * 60 * 1000;
    // Owner's decision in #322, stated here as a number so a change to the constant fails.
    const SEVEN_DAYS_LATER = new Date(NOW.getTime() + 7 * DAY_MS);
    const UNUSABLE_HASH = "scrypt:unusable-test-hash";
    const RECEIVED = { success: true, message: ACCESS_REQUEST_RECEIVED_MESSAGE };
    const REQUEST = { name: "Nurul Huda", email: "nurul@hopeforstrays.org" };

    function memberRow(overrides: Partial<MemberRecord> = {}): MemberRecord {
      return {
        id: "usr-existing-01",
        email: REQUEST.email,
        name: "Someone Already Here",
        role: ROLES.STAFF,
        status: "ACTIVE",
        lastLoginAt: null,
        invitedBy: null,
        hasPendingInvite: false,
        inviteExpiresAt: null,
        accessRequestExpiresAt: null,
        accessRequestNote: null,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        ...overrides,
      };
    }

    /** An insert that lost the race for the address: the adapter's P2002 shape, naming `email`. */
    function uniqueViolationOn(column: string) {
      return Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
        meta: { driverAdapterError: { cause: { constraint: { fields: [column] } } } },
      });
    }

    function lastAudit() {
      const [entry] = getAuditLogs(1);
      return entry;
    }

    beforeEach(() => {
      // Date only: the in-memory budgets read Date.now(), and nothing here waits on a timer.
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(NOW);

      vi.mocked(unusablePasswordHash).mockReset().mockResolvedValue(UNUSABLE_HASH);
      vi.mocked(countLiveAccessRequests).mockReset().mockResolvedValue(0);
      vi.mocked(findMemberByEmail).mockReset().mockResolvedValue(null);
      vi.mocked(createAccessRequest)
        .mockReset()
        .mockImplementation(async (input) =>
          memberRow({
            id: "usr-request-01",
            email: input.email,
            name: input.name,
            status: "PENDING",
            accessRequestExpiresAt: input.expiresAt.toISOString(),
            accessRequestNote: input.note,
          })
        );
      vi.mocked(renewLapsedAccessRequest).mockReset().mockResolvedValue(false);
      vi.mocked(listActiveSuperAdminEmails).mockReset().mockResolvedValue(["director@hopeforstrays.org"]);
      vi.mocked(sendAccessRequestAlertEmail).mockReset().mockResolvedValue({ success: true, simulated: true });
      vi.mocked(scheduleAfterResponse).mockReset();
      vi.mocked(checkSharedRateLimit).mockClear();
      vi.mocked(checkAddressRateLimit).mockClear();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("records a new address as a request that lapses in 7 days, and signs nobody in", async () => {
      const res = await requestAccessAction({
        name: "  Nurul Huda  ",
        email: "  Nurul@HopeForStrays.org ",
        note: "  I walk the dogs on Saturdays.  ",
      });

      // Exactly this object: no `user`, no session, nothing that differs by case.
      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledOnce();
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith({
        email: "nurul@hopeforstrays.org",
        name: "Nurul Huda",
        note: "I walk the dogs on Saturdays.",
        passwordHash: UNUSABLE_HASH,
        expiresAt: SEVEN_DAYS_LATER,
      });
      expect(cookieStore.size).toBe(0);
      await expect(getCurrentUserAction()).resolves.toEqual({ user: null });
    });

    it.each([
      ["omitted", undefined],
      ["empty", ""],
      ["only whitespace", "   \n\t "],
    ])("stores no note when the note is %s", async (_label, note) => {
      await requestAccessAction({ ...REQUEST, note });

      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(expect.objectContaining({ note: null }));
    });

    it("audits the outcome against the new row, and nothing the requester typed", async () => {
      await requestAccessAction({ ...REQUEST, note: "Please let me in" });

      expect(lastAudit()).toMatchObject({
        actorId: "anonymous",
        actorEmail: REQUEST.email,
        action: "AUTH_ACCESS_REQUESTED",
        entity: "User",
        entityId: "usr-request-01",
      });
      expect(lastAudit()?.details).toEqual({ outcome: "created" });
    });

    // Every status an address can already hold. The action must not branch on any of them.
    it.each<[UserStatus, Partial<MemberRecord>]>([
      ["ACTIVE", {}],
      ["INVITED", { hasPendingInvite: true, inviteExpiresAt: "2026-12-18T00:00:00.000Z" }],
      ["SUSPENDED", {}],
      ["PENDING", { accessRequestExpiresAt: new Date(NOW.getTime() + 3 * DAY_MS).toISOString() }],
      ["REJECTED", { accessRequestNote: "Asked before" }],
    ])("answers an address that is already %s exactly as a new one, and creates nothing", async (status, extra) => {
      vi.mocked(findMemberByEmail).mockResolvedValue(memberRow({ status, ...extra }));

      const res = await requestAccessAction(REQUEST);

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).not.toHaveBeenCalled();
      expect(cookieStore.size).toBe(0);
      expect(vi.mocked(scheduleAfterResponse)).not.toHaveBeenCalled();
      expect(lastAudit()).toMatchObject({ entityId: "usr-existing-01", details: { outcome: "existing" } });
    });

    it("renews a lapsed request when the same address asks again, with the same answer", async () => {
      vi.mocked(findMemberByEmail).mockResolvedValue(
        memberRow({ status: "PENDING", accessRequestExpiresAt: new Date(NOW.getTime() - DAY_MS).toISOString() })
      );
      vi.mocked(renewLapsedAccessRequest).mockResolvedValue(true);

      const res = await requestAccessAction({ ...REQUEST, note: " Asking again " });

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(renewLapsedAccessRequest)).toHaveBeenCalledWith({
        email: REQUEST.email,
        name: REQUEST.name,
        note: "Asking again",
        expiresAt: SEVEN_DAYS_LATER,
        now: NOW,
      });
      expect(vi.mocked(createAccessRequest)).not.toHaveBeenCalled();
      expect(vi.mocked(scheduleAfterResponse)).toHaveBeenCalledOnce();
      expect(lastAudit()).toMatchObject({ entityId: "usr-existing-01", details: { outcome: "renewed" } });
    });

    it.each([
      ["names the email column", uniqueViolationOn("email")],
      // No column at all: email is the only unique a new row can collide on besides its id.
      ["names nothing", Object.assign(new Error("Unique constraint failed"), { code: "P2002" })],
    ])("answers a concurrent request that won the insert exactly as a new one, when the P2002 %s", async (_label, error) => {
      vi.mocked(createAccessRequest).mockRejectedValue(error);

      const res = await requestAccessAction(REQUEST);

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(scheduleAfterResponse)).not.toHaveBeenCalled();
      expect(lastAudit()?.details).toEqual({ outcome: "existing" });
    });

    it.each([
      ["the insert fails for any other reason", () => vi.mocked(createAccessRequest).mockRejectedValue(new Error("ECONNRESET"))],
      ["the insert collides on a column other than email", () => vi.mocked(createAccessRequest).mockRejectedValue(uniqueViolationOn("id"))],
      ["the live requests cannot be counted", () => vi.mocked(countLiveAccessRequests).mockRejectedValue(new Error("P1001"))],
      ["the address cannot be looked up", () => vi.mocked(findMemberByEmail).mockRejectedValue(new Error("P1001"))],
      ["a lapsed request cannot be renewed", () => {
        vi.mocked(findMemberByEmail).mockResolvedValue(memberRow({ status: "PENDING" }));
        vi.mocked(renewLapsedAccessRequest).mockRejectedValue(new Error("P1001"));
      }],
    ])("says requests are unavailable, and records nothing, when %s", async (_label, arrange) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      arrange();

      const res = await requestAccessAction(REQUEST);

      expect(res).toStrictEqual({ success: false, error: ACCESS_REQUEST_UNAVAILABLE_MESSAGE });
      expect(cookieStore.size).toBe(0);
      expect(vi.mocked(scheduleAfterResponse)).not.toHaveBeenCalled();
      expect(getAuditLogs()).toEqual([]);
    });

    // The timing half of "one answer for every address": the expensive step runs on every path,
    // not only on the one that inserts.
    it.each([
      ["a new address", () => {}],
      ["an existing member", () => vi.mocked(findMemberByEmail).mockResolvedValue(memberRow())],
      ["a lapsed request being renewed", () => {
        vi.mocked(findMemberByEmail).mockResolvedValue(memberRow({ status: "PENDING" }));
        vi.mocked(renewLapsedAccessRequest).mockResolvedValue(true);
      }],
      ["a concurrent duplicate", () => vi.mocked(createAccessRequest).mockRejectedValue(uniqueViolationOn("email"))],
      ["a full approval list", () => vi.mocked(countLiveAccessRequests).mockResolvedValue(25)],
    ])("hashes an unusable password once for %s", async (_label, arrange) => {
      arrange();

      await requestAccessAction({ ...REQUEST, password: "Chosen-By-The-Caller-1" } as Parameters<
        typeof requestAccessAction
      >[0]);

      expect(vi.mocked(unusablePasswordHash)).toHaveBeenCalledOnce();
      // Never derived from anything the caller sent.
      expect(vi.mocked(unusablePasswordHash)).toHaveBeenCalledWith();
    });

    it.each([
      ["a new address", null],
      ["an existing member", memberRow()],
      ["a live request", memberRow({ status: "PENDING", accessRequestExpiresAt: SEVEN_DAYS_LATER.toISOString() })],
    ])("refuses %s alike once 25 requests are waiting, and writes nothing", async (_label, existing) => {
      vi.mocked(countLiveAccessRequests).mockResolvedValue(25);
      vi.mocked(findMemberByEmail).mockResolvedValue(existing);

      const res = await requestAccessAction(REQUEST);

      expect(res).toStrictEqual({ success: false, error: ACCESS_REQUESTS_FULL_MESSAGE });
      expect(vi.mocked(countLiveAccessRequests)).toHaveBeenCalledWith(NOW);
      // Checked before the lookup, so a full list cannot answer differently by address.
      expect(vi.mocked(findMemberByEmail)).not.toHaveBeenCalled();
      expect(vi.mocked(createAccessRequest)).not.toHaveBeenCalled();
      expect(vi.mocked(renewLapsedAccessRequest)).not.toHaveBeenCalled();
      expect(vi.mocked(scheduleAfterResponse)).not.toHaveBeenCalled();
      expect(lastAudit()).toMatchObject({ entityId: REQUEST.email, details: { outcome: "full" } });
    });

    it("still takes the 25th request when 24 are waiting", async () => {
      vi.mocked(countLiveAccessRequests).mockResolvedValue(24);

      await expect(requestAccessAction(REQUEST)).resolves.toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledOnce();
    });

    it.each([
      ["a one-letter name", { ...REQUEST, name: " A " }, /valid full name/],
      ["a name over 100 characters", { ...REQUEST, name: "N".repeat(101) }, /under 100 characters/],
      ["a malformed email", { ...REQUEST, email: "nurul-at-hopeforstrays.org" }, /valid email/],
      ["an email over 254 characters", { ...REQUEST, email: `${"a".repeat(250)}@x.org` }, /valid email/],
      ["a note over 300 characters", { ...REQUEST, note: "n".repeat(301) }, /under 300 characters/],
    ])("refuses %s before spending any budget or touching the database", async (_label, input, message) => {
      const res = await requestAccessAction(input);

      expect(res.success).toBe(false);
      expect(res.error).toMatch(message);
      expect(vi.mocked(checkAddressRateLimit)).not.toHaveBeenCalled();
      expect(vi.mocked(checkSharedRateLimit)).not.toHaveBeenCalled();
      for (const fn of [unusablePasswordHash, countLiveAccessRequests, findMemberByEmail, createAccessRequest]) {
        expect(vi.mocked(fn)).not.toHaveBeenCalled();
      }
      expect(getAuditLogs()).toEqual([]);
    });

    it("accepts a name of exactly 100 characters and a note of exactly 300", async () => {
      const res = await requestAccessAction({ ...REQUEST, name: "N".repeat(100), note: ` ${"n".repeat(300)} ` });

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(
        expect.objectContaining({ name: "N".repeat(100), note: "n".repeat(300) })
      );
    });

    it("ignores a legacy invite code, password and role, and records the same request", async () => {
      const legacy = {
        ...REQUEST,
        password: "ValidPassword123!",
        confirmPassword: "ValidPassword123!",
        staffInviteCode: "HOPE2026",
        role: ROLES.SUPER_ADMIN,
      } as Parameters<typeof requestAccessAction>[0];

      const res = await requestAccessAction(legacy);

      expect(res).toStrictEqual(RECEIVED);
      // Exactly these five fields: no role, and no hash of the password the caller chose.
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledOnce();
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith({
        email: REQUEST.email,
        name: REQUEST.name,
        note: null,
        passwordHash: UNUSABLE_HASH,
        expiresAt: SEVEN_DAYS_LATER,
      });
      expect(vi.mocked(renewLapsedAccessRequest)).not.toHaveBeenCalled();
      expect(cookieStore.size).toBe(0);
    });

    it("schedules the Super Admin alert after a new request, and does not send it inline", async () => {
      await requestAccessAction(REQUEST);

      expect(vi.mocked(scheduleAfterResponse)).toHaveBeenCalledOnce();
      expect(vi.mocked(sendAccessRequestAlertEmail)).not.toHaveBeenCalled();
    });

    it("alerts every active Super Admin with the live count, and nothing the requester typed", async () => {
      vi.mocked(listActiveSuperAdminEmails).mockResolvedValue(["director@hopeforstrays.org", "deputy@hopeforstrays.org"]);
      vi.mocked(countLiveAccessRequests).mockResolvedValueOnce(3).mockResolvedValueOnce(4);

      await requestAccessAction({ name: "Mallory Requester", email: "mallory@evil.example", note: "Visit https://evil.example" });
      const [[alert]] = vi.mocked(scheduleAfterResponse).mock.calls;
      await alert();

      expect(vi.mocked(sendAccessRequestAlertEmail).mock.calls).toEqual([
        [{ to: "director@hopeforstrays.org", liveRequestCount: 4 }],
        [{ to: "deputy@hopeforstrays.org", liveRequestCount: 4 }],
      ]);
      expect(JSON.stringify(vi.mocked(sendAccessRequestAlertEmail).mock.calls)).not.toMatch(/mallory|evil/i);
    });

    it("sends at most one alert per 10 minutes, however many requests arrive", async () => {
      for (const email of ["one@example.org", "two@example.org"]) {
        await requestAccessAction({ ...REQUEST, email });
      }
      for (const [alert] of vi.mocked(scheduleAfterResponse).mock.calls) await alert();
      expect(vi.mocked(sendAccessRequestAlertEmail)).toHaveBeenCalledOnce();

      vi.setSystemTime(NOW.getTime() + 10 * 60 * 1000 + 1000);
      vi.mocked(scheduleAfterResponse).mockClear();
      await requestAccessAction({ ...REQUEST, email: "three@example.org" });
      for (const [alert] of vi.mocked(scheduleAfterResponse).mock.calls) await alert();

      expect(vi.mocked(sendAccessRequestAlertEmail)).toHaveBeenCalledTimes(2);
    });
  });

  describe("logoutAction & getCurrentUserAction", () => {
    it("should clear session cookie on logout", async () => {
      // First login
      await loginAction({
        email: "admin@hopeforstrays.org",
        password: "admin123",
      });
      expect(cookieStore.get("hope_shelter_session")).toBeDefined();

      // Logout
      const logoutRes = await logoutAction();
      expect(logoutRes.success).toBe(true);
      expect(cookieStore.get("hope_shelter_session")).toBeUndefined();
    });

    it("should return the current session user when authenticated", async () => {
      await loginAction({
        email: "staff@hopeforstrays.org",
        password: "staff123",
      });

      const userRes = await getCurrentUserAction();
      expect(userRes.user).not.toBeNull();
      expect(userRes.user?.email).toBe("staff@hopeforstrays.org");
    });
  });
});
