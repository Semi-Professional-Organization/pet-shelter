import crypto from "node:crypto";
import { inspect } from "node:util";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { loginAction, requestAccessAction, logoutAction, getCurrentUserAction } from "@/actions/auth";
import { getStaffAuth, STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { prisma } from "@/lib/server/prisma";
import {
  countLiveAccessRequests,
  createAccessRequest,
  findMemberByEmail,
  listActiveSuperAdminEmails,
  renewLapsedAccessRequest,
  unusablePasswordHash,
} from "@/lib/server/memberStore";
import { hashPassword } from "@/lib/security/crypto";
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
import { ROLES, SessionCheckUnavailableError } from "@/lib/security/rbac";
import { acceptInvitationSchema } from "@/lib/validations/member";
import { addAccount } from "../setup/authSession";
import { mockCookieStore, mockRequestHeaders } from "../setup/nextMocks";

/** Set by the sign-in before Better Auth. Nothing reads it now. */
const RETIRED_COOKIE_NAME = "hope_shelter_session";

/** Somebody no seed lists, for the tests that need a password of their own. */
const DIRECTOR = {
  id: "usr-director-01",
  email: "director@hopeforstrays.org",
  name: "Test Director",
  role: ROLES.SUPER_ADMIN,
};

/** Every session the auth store holds, whoever it belongs to. */
async function sessionRows(): Promise<unknown[]> {
  const { adapter } = await getStaffAuth().$context;
  return adapter.findMany({ model: "session" });
}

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
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("loginAction", () => {
    const ADMIN = { email: "admin@hopeforstrays.org", password: "admin123" };
    const ADMIN_ID = "usr-admin-01";
    const INVALID = {
      success: false,
      error: "Invalid staff email or password. Please check your credentials.",
    };

    it("should successfully log in with valid demo credentials and set session cookie", async () => {
      const response = await loginAction(ADMIN);

      expect(response.success).toBe(true);
      expect(response.user).toBeDefined();
      expect(response.user?.email).toBe("admin@hopeforstrays.org");
      expect(response.user?.role).toBe(ROLES.SUPER_ADMIN);

      // The cookie the browser gets is one the app can read back.
      expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(true);
      expect((await getCurrentUserAction()).user?.id).toBe(ADMIN_ID);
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

      expect(response).toEqual(INVALID);
      expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
      expect(await sessionRows()).toEqual([]);
    });

    it("must NOT accept the removed master password for the ADMIN account", async () => {
      const response = await loginAction({
        email: "admin@hopeforstrays.org",
        password: "1234",
      });

      expect(response.success).toBe(false);
      expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
      expect(await sessionRows()).toEqual([]);
    });

    it("should reject login with wrong password", async () => {
      const response = await loginAction({
        email: "staff@hopeforstrays.org",
        password: "wrong-password-999",
      });

      expect(response).toEqual(INVALID);
      expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
      expect(await sessionRows()).toEqual([]);
    });

    it.each(["nobody@unknown.com", "not-an-address"])(
      "answers %s, which has no account, exactly as a wrong password",
      async (email) => {
        const response = await loginAction({ email, password: "somepassword" });

        expect(response).toEqual(INVALID);
        expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
      }
    );

    // Otherwise the response time says which addresses are shelter staff.
    it.each([
      ["an unknown address", "nobody@unknown.com"],
      ["a wrong password", ADMIN.email],
      ["an access request, which has no password", DIRECTOR.email],
    ])("costs one password hash to refuse %s", async (_label, email) => {
      await addAccount({ ...DIRECTOR, status: "PENDING" });
      const scrypt = vi.spyOn(crypto, "scrypt");

      expect(await loginAction({ email, password: "somepassword" })).toEqual(INVALID);

      expect(scrypt).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["no credentials", null],
      ["an email that is no string", { email: { length: 8 }, password: "admin123" }],
    ])("asks for both when it is sent %s", async (_label, credentials) => {
      expect(await loginAction(credentials as never)).toEqual({
        success: false,
        error: "Email and password are required.",
      });
    });

    it.each([
      ["an object", { length: 8 }],
      ["a list holding the right password", ["admin123"]],
      ["a number", 5],
    ])("asks for a password when it is sent %s, and does not call it an outage", async (_label, password) => {
      expect(await loginAction({ email: "admin@hopeforstrays.org", password: password as never })).toEqual({
        success: false,
        error: "Email and password are required.",
      });
    });

    // The invitation form sets no maximum, and Better Auth's own is 128.
    it("signs in with a correct password of 200 characters", async () => {
      const password = "x9".repeat(100);
      await addAccount({ ...DIRECTOR, passwordHash: await hashPassword(password) });

      expect((await loginAction({ email: DIRECTOR.email, password })).success).toBe(true);
      expect(await loginAction({ email: DIRECTOR.email, password: `${password}x` })).toEqual(INVALID);
    });

    describe("sign-in limits", () => {
      const TOO_MANY = {
        success: false,
        error: expect.stringMatching(/Too many login attempts/),
        retryAfterSeconds: expect.any(Number),
      };

      afterEach(() => {
        vi.useRealTimers();
      });

      it("refuses the sixth attempt on one account within a minute, without checking the password", async () => {
        for (let i = 0; i < 5; i++) {
          // One budget, however the address is typed.
          const email = i % 2 ? ` ${ADMIN.email.toUpperCase()} ` : ADMIN.email;
          expect(await loginAction({ email, password: `wrong-${i}` })).toEqual(INVALID);
        }
        const scrypt = vi.spyOn(crypto, "scrypt");

        const blocked = await loginAction(ADMIN);

        expect(blocked).toEqual(TOO_MANY);
        expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
        expect(scrypt).not.toHaveBeenCalled();
        expect(await sessionRows()).toEqual([]);

        // Only the limit refused it: the same credentials sign in a minute later.
        vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
        expect((await loginAction(ADMIN)).success).toBe(true);
      });

      it("counts the attempts that succeed", async () => {
        for (let i = 0; i < 5; i++) expect((await loginAction(ADMIN)).success).toBe(true);
        const fifth = await sessionRows();

        expect(await loginAction(ADMIN)).toEqual(TOO_MANY);
        // No sixth session, and the fifth is still theirs.
        expect(fifth).toHaveLength(1);
        expect(await sessionRows()).toEqual(fifth);
      });

      it("refuses the 21st attempt from one network address, whichever accounts it tried", async () => {
        vi.stubEnv("VERCEL", "1");
        mockRequestHeaders().set("x-vercel-forwarded-for", "203.0.113.7");
        const tried = await Promise.all(
          Array.from({ length: 20 }, (_, i) => loginAction({ email: `spray-${i}@example.org`, password: "guess" }))
        );
        expect(tried).toEqual(Array(20).fill(INVALID));
        const scrypt = vi.spyOn(crypto, "scrypt");

        expect(await loginAction(ADMIN)).toEqual(TOO_MANY);
        expect(scrypt).not.toHaveBeenCalled();
        expect(await sessionRows()).toEqual([]);

        mockRequestHeaders().set("x-vercel-forwarded-for", "203.0.113.8");
        expect((await loginAction(ADMIN)).success).toBe(true);
      });
    });

    describe("audit log and last sign-in", () => {
      it("records a sign-in under the member, and stamps lastLoginAt", async () => {
        const update = vi.spyOn(prisma.user, "update");

        await loginAction(ADMIN);

        expect(getAuditLogs()).toMatchObject([
          {
            actorId: ADMIN_ID,
            actorEmail: ADMIN.email,
            actorRole: ROLES.SUPER_ADMIN,
            action: "AUTH_LOGIN_SUCCESS",
            entity: "Auth",
            entityId: ADMIN_ID,
          },
        ]);
        expect(update).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ where: { id: ADMIN_ID }, data: { lastLoginAt: expect.any(Date) } })
        );
      });

      it("records a wrong password under nobody, and stamps nothing", async () => {
        const update = vi.spyOn(prisma.user, "update");

        await loginAction({ email: ADMIN.email, password: "wrong-password-999" });

        expect(getAuditLogs()).toMatchObject([
          {
            actorId: "anonymous",
            actorEmail: ADMIN.email,
            actorRole: "UNKNOWN",
            action: "AUTH_LOGIN_FAILED",
            entity: "Auth",
            entityId: ADMIN.email,
            details: { reason: "Invalid email or password" },
          },
        ]);
        expect(JSON.stringify(getAuditLogs())).not.toContain("wrong-password-999");
        expect(update).not.toHaveBeenCalled();
      });
    });

    describe("the cookie", () => {
      it("lasts 24 hours, is hidden from scripts, and is sent over HTTPS only in production", async () => {
        const password = "CorrectHorseBattery1";
        await addAccount({ ...DIRECTOR, passwordHash: await hashPassword(password) });
        // Exact, so an attribute that widens it, such as `domain`, fails here too.
        const cookie = {
          name: STAFF_SESSION_COOKIE_NAME,
          value: expect.stringMatching(/^[^.]+\../),
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 86_400,
        };

        await loginAction({ email: DIRECTOR.email, password });
        expect(mockCookieStore.getAll()).toEqual([{ ...cookie, secure: false }]);

        vi.stubEnv("NODE_ENV", "production");
        await loginAction({ email: DIRECTOR.email, password });
        expect(mockCookieStore.getAll()).toEqual([{ ...cookie, secure: true }]);
      });

      it("replaces the retired cookie", async () => {
        mockCookieStore.seed(RETIRED_COOKIE_NAME, "sealed.signature");
        const set = vi.spyOn(mockCookieStore, "set");

        await loginAction(ADMIN);

        expect(mockCookieStore.getAll().map(({ name }) => name)).toEqual([STAFF_SESSION_COOKIE_NAME]);
        // A browser deletes a cookie only when the path matches the one it was set with.
        expect(set).toHaveBeenCalledWith(RETIRED_COOKIE_NAME, "", expect.objectContaining({ path: "/", maxAge: 0 }));
      });

      it("is the only thing that carries the session token", async () => {
        const response = await loginAction(ADMIN);

        const [token, signature] = String(mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value).split(".");
        expect(await sessionRows()).toMatchObject([{ token, userId: ADMIN_ID }]);
        const returned = JSON.stringify([response, await getCurrentUserAction()]);
        expect(returned).toContain(ADMIN.email);
        expect(returned).not.toContain(token);
        expect(returned).not.toContain(signature);
      });
    });

    it.each([
      ["the account cannot be looked up", "findUserByEmail"],
      ["the session cannot be written", "createSession"],
    ] as const)("says sign-in is unavailable, not that the password was wrong, when %s", async (_label, method) => {
      const { internalAdapter } = await getStaffAuth().$context;
      const outage = vi.spyOn(internalAdapter, method).mockRejectedValue(new Error(`Refused: ${ADMIN.email}`));
      const update = vi.spyOn(prisma.user, "update");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(await loginAction(ADMIN)).toEqual({
        success: false,
        error:
          "Sign-in is unavailable right now. This does not mean your password is wrong. Please try again in a few minutes.",
      });

      expect(getAuditLogs()).toEqual([]);
      expect(mockCookieStore.getAll()).toEqual([]);
      expect(await sessionRows()).toEqual([]);
      expect(update).not.toHaveBeenCalled();
      // The failure is logged, without the text that can quote a row.
      expect(log).toHaveBeenCalled();
      // `inspect`, as the console prints it: `JSON.stringify` drops an Error's message.
      expect(inspect(log.mock.calls, { depth: 10 })).not.toContain(ADMIN.email);

      // Only the outage refused it.
      outage.mockRestore();
      expect((await loginAction(ADMIN)).success).toBe(true);
    });
  });

  /**
   * Public staff sign-up records an access request and nothing more (#322).
   *
   * The registerAction cases that stood here are gone with the action: there is no invite code
   * to check, no role to request and no password to choose, and nobody is signed in. What
   * replaces them is the property the public form now has to keep: every accepted request gets
   * a reply worded the same, whatever the address already is, so the reply cannot be used to
   * test which addresses belong to shelter staff. The cap and the response time still can,
   * slowly; both are accepted limits in tasks/decisions/2026-12-24-the-access-request-form-keeps-five-known-limits.md.
   * What is pinned here for timing is that every address costs one lookup and one write.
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
      // One lookup and one write, the INSERT; the UPDATE an existing address costs is not sent.
      expect(vi.mocked(findMemberByEmail)).toHaveBeenCalledOnce();
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledOnce();
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith({
        email: "nurul@hopeforstrays.org",
        name: "Nurul Huda",
        note: "I walk the dogs on Saturdays.",
        passwordHash: UNUSABLE_HASH,
        expiresAt: SEVEN_DAYS_LATER,
      });
      expect(vi.mocked(renewLapsedAccessRequest)).not.toHaveBeenCalled();
      expect(mockCookieStore.getAll()).toEqual([]);
      await expect(getCurrentUserAction()).resolves.toEqual({ user: null });
    });

    // Built rather than escaped: these are the characters a pasted note can carry.
    const LINE_SEPARATOR = String.fromCharCode(0x2028);
    const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

    it.each([
      ["omitted", undefined],
      ["empty", ""],
      ["only whitespace", "   \n\t "],
      ["only line breaks of every kind", `\n\r\n\r${LINE_SEPARATOR}${PARAGRAPH_SEPARATOR}\n`],
    ])("stores no note when the note is %s", async (_label, note) => {
      await requestAccessAction({ ...REQUEST, note });

      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(expect.objectContaining({ note: null }));
    });

    // The panel shows the note with its line breaks, and anyone can write one. A note of line
    // breaks would otherwise be hundreds of blank lines tall on the Members page.
    it.each([
      ["a run of line feeds", `a${"\n".repeat(298)}b`, "a\n\nb"],
      ["a run of CRLF pairs", `a${"\r\n".repeat(149)}b`, "a\n\nb"],
      ["a run of Unicode line separators", `a${LINE_SEPARATOR.repeat(298)}b`, "a\n\nb"],
      ["lines holding only spaces and tabs", "a\n \n\t\n   \n \nb", "a\n\nb"],
      ["one blank line between paragraphs", "First line.\n\nSecond line.", "First line.\n\nSecond line."],
      ["single line breaks", "Line one\nLine two\r\nLine three", "Line one\nLine two\nLine three"],
    ])("stores at most one blank line in a row, given %s", async (_label, note, stored) => {
      const res = await requestAccessAction({ ...REQUEST, note });

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(expect.objectContaining({ note: stored }));
    });

    it("tidies a note before checking its length without stalling on a long run of spaces", async () => {
      // Anyone can send the action a note far past the form's limit, and it is tidied before the
      // length check. A backtracking pattern took seconds on this and a minute on 80,000 spaces.
      const started = performance.now();

      const res = await requestAccessAction({ ...REQUEST, note: `${" ".repeat(30_000)}x` });

      expect(performance.now() - started).toBeLessThan(1_000);
      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(expect.objectContaining({ note: "x" }));
    });

    it("stores a renewal's note the same way", async () => {
      vi.mocked(findMemberByEmail).mockResolvedValue(
        memberRow({ status: "PENDING", accessRequestExpiresAt: new Date(NOW.getTime() - DAY_MS).toISOString() })
      );

      await requestAccessAction({ ...REQUEST, note: `again${"\n".repeat(50)}please` });

      expect(vi.mocked(renewLapsedAccessRequest)).toHaveBeenCalledWith(
        expect.objectContaining({ note: "again\n\nplease" })
      );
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
      // One lookup and one write, as for a new address. The conditional UPDATE matches nothing
      // here, but it is sent anyway: skipping it would make a known address a round trip faster.
      expect(vi.mocked(findMemberByEmail)).toHaveBeenCalledOnce();
      expect(vi.mocked(renewLapsedAccessRequest)).toHaveBeenCalledOnce();
      expect(vi.mocked(renewLapsedAccessRequest)).toHaveBeenCalledWith({
        email: REQUEST.email,
        name: REQUEST.name,
        note: null,
        expiresAt: SEVEN_DAYS_LATER,
        now: NOW,
      });
      expect(vi.mocked(createAccessRequest)).not.toHaveBeenCalled();
      expect(mockCookieStore.getAll()).toEqual([]);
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
      expect(vi.mocked(findMemberByEmail)).toHaveBeenCalledOnce();
      expect(vi.mocked(renewLapsedAccessRequest)).toHaveBeenCalledOnce();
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
      // Still one lookup and one write: the INSERT that lost, and no UPDATE after it.
      expect(vi.mocked(findMemberByEmail)).toHaveBeenCalledOnce();
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledOnce();
      expect(vi.mocked(renewLapsedAccessRequest)).not.toHaveBeenCalled();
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
      expect(mockCookieStore.getAll()).toEqual([]);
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

    it("spends the address budget and no budget on the email", async () => {
      await requestAccessAction(REQUEST);

      expect(vi.mocked(checkAddressRateLimit).mock.calls).toEqual([["register", 10, 60_000, { shared: true }]]);
      expect(vi.mocked(checkSharedRateLimit)).not.toHaveBeenCalled();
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
      for (const fn of [unusablePasswordHash, countLiveAccessRequests, findMemberByEmail, createAccessRequest]) {
        expect(vi.mocked(fn)).not.toHaveBeenCalled();
      }
      expect(getAuditLogs()).toEqual([]);
    });

    it("accepts a name of exactly 100 characters, a note of exactly 300, and an address of exactly 254", async () => {
      const email = `${"a".repeat(248)}@x.org`;
      expect(email).toHaveLength(254);

      const res = await requestAccessAction({ name: "N".repeat(100), email, note: ` ${"n".repeat(300)} ` });

      expect(res).toStrictEqual(RECEIVED);
      expect(vi.mocked(createAccessRequest)).toHaveBeenCalledWith(
        expect.objectContaining({ name: "N".repeat(100), email, note: "n".repeat(300) })
      );
    });

    // An approved request becomes an invitation, redeemed at /admin/invite through
    // acceptInvitationSchema. An address the form took and that schema refuses would be approved,
    // emailed a link, and could never be activated or re-invited.
    const UNREDEEMABLE_ADDRESSES = [
      "jörg@example.de",
      "user@müller.de",
      "us#er@example.com",
      "a@b.c",
      "first..last@example.com",
      ".lead@example.com",
      "user@ex_ample.com",
      "user@example.com.",
      // Renders right to left as if it were a shelter-domain address.
      `x${String.fromCharCode(0x202e)}gro.syartsrofepoh@evil.com`,
    ];

    it.each(UNREDEEMABLE_ADDRESSES)(
      "refuses %j, which no invitation could be redeemed for, before spending any budget",
      async (email) => {
        const res = await requestAccessAction({ ...REQUEST, email });

        expect(res).toStrictEqual({ success: false, error: "Please enter a valid email address." });
        expect(vi.mocked(checkAddressRateLimit)).not.toHaveBeenCalled();
        expect(vi.mocked(findMemberByEmail)).not.toHaveBeenCalled();
        expect(vi.mocked(createAccessRequest)).not.toHaveBeenCalled();
      }
    );

    it("takes only addresses an invitation can be redeemed for", async () => {
      const candidates = [
        ...UNREDEEMABLE_ADDRESSES,
        "ok.person@shelter.org",
        "o'brien@example.ie",
        "first.last+fosters@example.co.uk",
        "  Mixed.Case@Example.ORG ",
      ];
      const redeemable = (email: string) =>
        acceptInvitationSchema.safeParse({
          email,
          token: "token",
          password: "Long-enough-and-unpublished-1",
          confirmPassword: "Long-enough-and-unpublished-1",
        }).success;

      const taken: string[] = [];
      for (const email of candidates) {
        if ((await requestAccessAction({ ...REQUEST, email })).success) taken.push(email);
      }

      expect(taken.filter((email) => !redeemable(email))).toEqual([]);
      // And the check is not vacuous: the ordinary addresses got through.
      expect(taken).toHaveLength(4);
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
      expect(mockCookieStore.getAll()).toEqual([]);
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

    it("records the failed alerts of five Super Admins within one send's time limit", async () => {
      const { sendAccessRequestAlertEmail: realSend, EMAIL_SEND_TIMEOUT_MS } =
        await vi.importActual<typeof import("@/lib/email")>("@/lib/email");
      vi.mocked(sendAccessRequestAlertEmail).mockImplementation(realSend);
      const superAdmins = [1, 2, 3, 4, 5, 6].map((n) => `super${n}@hopeforstrays.org`);
      vi.mocked(listActiveSuperAdminEmails).mockResolvedValue(superAdmins);
      vi.stubEnv("RESEND_API_KEY", "test_key");
      // Takes the request and never answers.
      vi.stubGlobal("fetch", (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        })
      );
      const silenced = vi.spyOn(console, "error").mockImplementation(() => {});
      await requestAccessAction(REQUEST);
      const [[alert]] = vi.mocked(scheduleAfterResponse).mock.calls;

      vi.useRealTimers();
      vi.useFakeTimers({ now: NOW });
      const done = alert();
      await vi.advanceTimersByTimeAsync(EMAIL_SEND_TIMEOUT_MS);

      const failedSoFar = () =>
        getAuditLogs(20)
          .filter((entry) => entry.action === "EMAIL_FAILED")
          .map((entry) => entry.details?.recipient)
          .sort();
      expect(failedSoFar()).toEqual(superAdmins.slice(0, 5));

      await vi.advanceTimersByTimeAsync(EMAIL_SEND_TIMEOUT_MS);
      await done;
      expect(failedSoFar()).toEqual(superAdmins);
      silenced.mockRestore();
    });

    it("tries every Super Admin when one alert throws, and still reports the throw", async () => {
      vi.mocked(listActiveSuperAdminEmails).mockResolvedValue(["director@hopeforstrays.org", "deputy@hopeforstrays.org"]);
      vi.mocked(sendAccessRequestAlertEmail).mockRejectedValueOnce(new Error("template broke"));

      await requestAccessAction(REQUEST);
      const [[alert]] = vi.mocked(scheduleAfterResponse).mock.calls;

      // scheduleAfterResponse logs what its work throws; a swallowed one would leave no trace.
      await expect(alert()).rejects.toThrow("template broke");
      expect(vi.mocked(sendAccessRequestAlertEmail)).toHaveBeenCalledTimes(2);
    });

    it("sends at most one alert per 10 minutes, however many requests arrive", async () => {
      for (const email of ["one@example.org", "two@example.org"]) {
        await requestAccessAction({ ...REQUEST, email });
      }
      for (const [alert] of vi.mocked(scheduleAfterResponse).mock.calls) await alert();
      expect(vi.mocked(sendAccessRequestAlertEmail)).toHaveBeenCalledOnce();
      // From the shared budget, the one every instance spends. With no DATABASE_URL here it runs
      // in memory, so the count above cannot tell a shared gate from a per-instance one; this can.
      expect(vi.mocked(checkSharedRateLimit)).toHaveBeenCalledWith("access-request-alert", 1, 10 * 60 * 1000);

      vi.setSystemTime(NOW.getTime() + 10 * 60 * 1000 + 1000);
      vi.mocked(scheduleAfterResponse).mockClear();
      await requestAccessAction({ ...REQUEST, email: "three@example.org" });
      for (const [alert] of vi.mocked(scheduleAfterResponse).mock.calls) await alert();

      expect(vi.mocked(sendAccessRequestAlertEmail)).toHaveBeenCalledTimes(2);
    });
  });

  describe("logoutAction & getCurrentUserAction", () => {
    const STAFF = { email: "staff@hopeforstrays.org", password: "staff123" };
    const STAFF_ID = "usr-staff-01";

    it("should clear session cookie on logout, and the retired one", async () => {
      await loginAction(STAFF);
      mockCookieStore.seed(RETIRED_COOKIE_NAME, "sealed.signature");
      expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(true);
      const set = vi.spyOn(mockCookieStore, "set");

      expect(await logoutAction()).toEqual({ success: true });

      expect(mockCookieStore.getAll()).toEqual([]);
      // A browser deletes a cookie only when the path matches the one it was set with.
      for (const name of [STAFF_SESSION_COOKIE_NAME, RETIRED_COOKIE_NAME]) {
        expect(set).toHaveBeenCalledWith(name, "", expect.objectContaining({ path: "/", maxAge: 0 }));
      }
    });

    it("deletes the session, so a copy of the cookie signs nobody in", async () => {
      await loginAction(STAFF);
      const copy = String(mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value);
      expect((await getCurrentUserAction()).user?.id).toBe(STAFF_ID);

      await logoutAction();

      expect(await sessionRows()).toEqual([]);
      mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, copy);
      expect(await getCurrentUserAction()).toEqual({ user: null });
    });

    // Next decodes a cookie before anything here reads it, so any spelling arrives as the issued one.
    it("refuses a percent-encoded copy of a signed-out cookie, which worked until then", async () => {
      await loginAction(STAFF);
      const issued = String(mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value);
      const encoded = Array.from(issued, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
      const arrived = new NextRequest("http://localhost/admin", {
        headers: { cookie: `${STAFF_SESSION_COOKIE_NAME}=${encoded}` },
      }).cookies.get(STAFF_SESSION_COOKIE_NAME)?.value;
      mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, String(arrived));
      expect((await getCurrentUserAction()).user?.id).toBe(STAFF_ID);

      await logoutAction();

      mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, String(arrived));
      expect(await getCurrentUserAction()).toEqual({ user: null });
    });

    it("ends only the session of the browser that signed out", async () => {
      await loginAction(STAFF);
      const otherBrowser = String(mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value);
      mockCookieStore.delete(STAFF_SESSION_COOKIE_NAME);
      await loginAction(STAFF);

      await logoutAction();

      mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, otherBrowser);
      expect((await getCurrentUserAction()).user?.id).toBe(STAFF_ID);
    });

    it("records who signed out", async () => {
      await loginAction(STAFF);

      await logoutAction();

      expect(getAuditLogs(1)).toMatchObject([
        {
          actorId: STAFF_ID,
          actorEmail: STAFF.email,
          actorRole: ROLES.STAFF,
          action: "AUTH_LOGOUT",
          entity: "Auth",
          entityId: STAFF_ID,
        },
      ]);
    });

    // The library swallows a failed delete and not every other failure, so both are here.
    it.each([
      [
        "the store cannot answer",
        async () => {
          const { internalAdapter } = await getStaffAuth().$context;
          vi.spyOn(internalAdapter, "findSession").mockRejectedValue(new Error("down"));
          vi.spyOn(internalAdapter, "deleteSession").mockRejectedValue(new Error("down"));
        },
      ],
      [
        "the library itself fails",
        async () => {
          vi.spyOn(getStaffAuth().api, "getSession").mockRejectedValue(new Error("down"));
          vi.spyOn(getStaffAuth().api, "signOut").mockRejectedValue(new Error("down"));
        },
      ],
    ])("still clears both cookies when %s", async (_label, breakIt) => {
      await loginAction(STAFF);
      mockCookieStore.seed(RETIRED_COOKIE_NAME, "sealed.signature");
      await breakIt();
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(getCurrentUserAction()).rejects.toBeInstanceOf(SessionCheckUnavailableError);
      const deletion = vi.spyOn(getStaffAuth().api, "signOut");

      expect(await logoutAction()).toEqual({ success: true });

      expect(mockCookieStore.getAll()).toEqual([]);
      // It would fail too, and the browser keeps its cookie for as long as both take.
      expect(deletion).not.toHaveBeenCalled();
      // Nobody can say who signed out.
      expect(getAuditLogs().filter(({ action }) => action === "AUTH_LOGOUT")).toEqual([]);
    });

    it("still clears both cookies when only the delete fails", async () => {
      await loginAction(STAFF);
      mockCookieStore.seed(RETIRED_COOKIE_NAME, "sealed.signature");
      vi.spyOn(getStaffAuth().api, "signOut").mockRejectedValue(new Error("down"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      expect(await logoutAction()).toEqual({ success: true });

      expect(mockCookieStore.getAll()).toEqual([]);
      expect(getAuditLogs(1)).toMatchObject([{ action: "AUTH_LOGOUT", actorId: STAFF_ID }]);
    });

    it("should return the current session user when authenticated", async () => {
      await loginAction(STAFF);

      const userRes = await getCurrentUserAction();
      expect(userRes.user).not.toBeNull();
      expect(userRes.user?.email).toBe("staff@hopeforstrays.org");
    });
  });
});
