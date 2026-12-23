import { describe, it, expect, beforeEach, vi } from "vitest";
import { loginAction } from "@/actions/auth";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { hashPassword } from "@/lib/security/crypto";
import { USER_STATUSES, type UserStatus } from "@/lib/security/permissions";
import { ROLES } from "@/lib/security/rbac";
import { getStaffAuth, STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { recordLogin } from "@/lib/server/memberStore";
import { addAccount, type TestAccount } from "../setup/authSession";
import { mockCookieStore } from "../setup/nextMocks";

/**
 * The account-status gate on sign-in.
 *
 * The library checks the password and would then start a session for anybody. A hook in
 * `src/lib/server/auth.ts` refuses everyone who is not ACTIVE before the session is written: a
 * suspended member cannot obtain a fresh 24-hour session, and an invitee cannot sign in before
 * redeeming their link.
 */

vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  recordLogin: vi.fn(),
}));

const PASSWORD = "CorrectHorseBattery1";
const MEMBER = {
  id: "usr-1",
  email: "member@hopeforstrays.org",
  name: "Test Member",
  role: ROLES.ANIMAL_MANAGER,
};
const CREDENTIALS = { email: MEMBER.email, password: PASSWORD };

const INVALID_CREDENTIALS = {
  success: false,
  error: "Invalid staff email or password. Please check your credentials.",
};

let passwordHash: string | undefined;

/** Every member here has the same password, so only the status can refuse the right one. */
async function addMember(account: Partial<TestAccount>): Promise<void> {
  // Derived once: scrypt is deliberately slow.
  passwordHash ??= await hashPassword(PASSWORD);
  await addAccount({ ...MEMBER, passwordHash, ...account });
}

async function expectNobodySignedIn(): Promise<void> {
  const { adapter } = await getStaffAuth().$context;
  expect(await adapter.findMany({ model: "session" })).toEqual([]);
  expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
  expect(vi.mocked(recordLogin)).not.toHaveBeenCalled();
}

describe("Login account-status gate", () => {
  beforeEach(() => {
    vi.mocked(recordLogin).mockReset().mockResolvedValue();
  });

  it("admits an ACTIVE member and issues a session cookie", async () => {
    await addMember({ status: USER_STATUSES.ACTIVE });

    const res = await loginAction(CREDENTIALS);

    expect(res.success).toBe(true);
    expect(res.user?.role).toBe(ROLES.ANIMAL_MANAGER);
    expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(true);
  });

  // An access request (PENDING or REJECTED) is a users row with an unusable password (#322), so it
  // should never get this far. The fixture's password matches anyway, to prove the gate refuses on
  // its own: one that listed only SUSPENDED and INVITED would admit both of these. It is answered as
  // a wrong password, word for word: a requester was never sent an invitation to point at.
  it.each<[UserStatus, string]>([
    [USER_STATUSES.SUSPENDED, "This staff account has been suspended. Contact a shelter administrator."],
    [
      USER_STATUSES.INVITED,
      "This account has not been activated yet. Please use the invitation link sent to your email.",
    ],
    [USER_STATUSES.PENDING, INVALID_CREDENTIALS.error],
    [USER_STATUSES.REJECTED, INVALID_CREDENTIALS.error],
  ])("refuses the right password of somebody who is %s, and starts no session", async (status, error) => {
    await addMember({ status });

    expect(await loginAction(CREDENTIALS)).toEqual({ success: false, error });

    await expectNobodySignedIn();
    // This entry is written only once the password was right, so nothing but the status refused it.
    expect(getAuditLogs()).toMatchObject([
      {
        actorId: MEMBER.id,
        actorEmail: MEMBER.email,
        actorRole: MEMBER.role,
        action: "AUTH_LOGIN_BLOCKED",
        entity: "Auth",
        entityId: MEMBER.id,
        details: { reason: `Account status is ${status}` },
      },
    ]);
  });

  // The status is told only to somebody who knows the password. Otherwise the form says which
  // addresses have accounts, and which of those are suspended.
  it.each<UserStatus>([
    USER_STATUSES.SUSPENDED,
    USER_STATUSES.INVITED,
    USER_STATUSES.PENDING,
    USER_STATUSES.REJECTED,
  ])("answers a wrong password the same when the member is %s", async (status) => {
    await addMember({ status });

    expect(await loginAction({ ...CREDENTIALS, password: "wrong-password-999" })).toEqual(INVALID_CREDENTIALS);

    await expectNobodySignedIn();
    expect(getAuditLogs()).toMatchObject([
      { actorId: "anonymous", actorEmail: MEMBER.email, action: "AUTH_LOGIN_FAILED", entityId: MEMBER.email },
    ]);
  });

  it("normalises a deprecated role stored on the row", async () => {
    await addMember({ role: ROLES.ADMIN });

    const res = await loginAction(CREDENTIALS);

    expect(res.success).toBe(true);
    expect(res.user?.role).toBe(ROLES.SUPER_ADMIN);
    expect(getAuditLogs()).toMatchObject([{ action: "AUTH_LOGIN_SUCCESS", actorRole: ROLES.SUPER_ADMIN }]);
  });

  it("waits for lastLoginAt to be stamped before it answers", async () => {
    await addMember({});
    // A serverless host can suspend execution once the response is sent, and drop the write.
    let stamped = false;
    vi.mocked(recordLogin).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      stamped = true;
    });

    await loginAction(CREDENTIALS);

    expect(stamped).toBe(true);
    expect(vi.mocked(recordLogin)).toHaveBeenCalledExactlyOnceWith(MEMBER.id);
  });
});
