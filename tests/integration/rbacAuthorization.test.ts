import { describe, it, expect, afterEach, beforeEach, beforeAll, vi } from "vitest";
import {
  getPrismaDouble,
  makeDbApplication,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
import { mockCookieStore } from "../setup/nextMocks";
import { TEST_ADMIN, addAccount, signInAs } from "../setup/authSession";
// Static, not imported inside the first test: `vi.mock` is hoisted above every
// import in this file, so the actions bind to the double either way, and a
// dynamic import only made that first test load the whole action graph against
// its own 5 s timeout.
import { deleteApplication, getApplications, updateApplicationStatus } from "@/actions/applications";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { hashPassword } from "@/lib/security/crypto";
import { getCurrentSession, startSession } from "@/lib/security/session";
import { STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";

/**
 * Tier 3a — RBAC on the Server Action surface, under `STRICT_PERSISTENCE=true`.
 *
 * Tier 2 covers `assertAuthorized` in isolation. What it cannot show is whether
 * each *action* actually consults it, and whether it does so before touching
 * data. That ordering is the security property: a check that runs after the
 * query has already leaked the row it was meant to protect. The read refusals
 * are checked once for the whole action ("never reaches the database for a
 * rejected caller"); each status-change and delete refusal asserts it itself.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

// Status changes dispatch applicant email. Doubled so an authorized case cannot
// fail on an outbound network call it is not testing.
vi.mock("@/lib/email", () => ({
  sendApplicationConfirmationEmail: vi.fn().mockResolvedValue(undefined),
  sendStaffApplicationAlert: vi.fn().mockResolvedValue(undefined),
  sendApplicationStatusUpdateEmail: vi.fn().mockResolvedValue(undefined),
  sendInterviewInvitationEmail: vi.fn().mockResolvedValue(undefined),
}));

let prismaDouble: PrismaDouble;

beforeAll(async () => {
  prismaDouble = await getPrismaDouble();
});

/**
 * Every database method that reads or writes *business* data, for "was any data
 * touched?" assertions.
 *
 * `user` is deliberately excluded. Resolving the caller is itself a database
 * read: `getVerifiedSession()` re-reads the member's live role and status so a
 * suspension or demotion takes effect on the next request, not when the 24-hour
 * session ends. It has to happen before anybody can be refused.
 *
 * The property these assertions defend is unchanged and is the one that matters:
 * a refused caller must not reach applications, pets, or the audit log.
 */
function databaseCalls(): number {
  return [
    prismaDouble.pet,
    prismaDouble.adoptionApplication,
    prismaDouble.auditLog,
  ]
    .flatMap((model) => Object.values(model))
    .reduce((total, spy) => total + spy.mock.calls.length, 0);
}

beforeEach(() => {
  resetPrismaDouble(prismaDouble);
  // The global harness clears the jar too; restated here because every test in
  // this file depends on starting signed out.
  mockCookieStore.clear();
});

/**
 * An application the database holds and the fixture mirror does not.
 *
 * The id is the point. The mirror is seeded from `src/data/applications.json`,
 * so with a fixture id such as `app-001` an action that consulted the mirror
 * could succeed without the database ever answering for the row. This one exists
 * only in the double: an admitted caller succeeds only by reading and writing
 * through it.
 */
const SUBMITTED_APPLICATION = makeDbApplication({ id: "itest-app-submitted", status: "SUBMITTED" });

/** Arranges the database to hold `SUBMITTED_APPLICATION`, as every single-row read sees it. */
function givenPersistedApplication() {
  prismaDouble.adoptionApplication.findUnique.mockImplementation(
    async (args?: { where?: { id?: string } }) =>
      args?.where?.id === SUBMITTED_APPLICATION.id ? SUBMITTED_APPLICATION : null
  );
  // The status change's conditional write, on the status and notes as read, finds the one row
  // still holding both.
  prismaDouble.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  prismaDouble.adoptionApplication.delete.mockResolvedValue(SUBMITTED_APPLICATION);
}

describe("RBAC on the Server Action surface", () => {
  describe("reading applications (ADMIN, COORDINATOR, STAFF)", () => {
    it("rejects an anonymous caller", async () => {
      await expect(getApplications()).rejects.toThrow(/sign in/i);
    });

    it("rejects a VOLUNTEER by role", async () => {
      await signInAs("VOLUNTEER");

      await expect(getApplications()).rejects.toThrow(/not authorized/i);
    });

    it("never reaches the database for a rejected caller", async () => {
      await signInAs("VOLUNTEER");

      await expect(getApplications()).rejects.toThrow();

      // Applications carry applicant PII under PDPA 2010. Authorization has to
      // gate the query, not filter its result.
      expect(databaseCalls()).toBe(0);
    });

    it.each(["ADMIN", "COORDINATOR", "STAFF"] as const)("admits a %s", async (role) => {
      await signInAs(role);

      await expect(getApplications()).resolves.toBeInstanceOf(Array);
      expect(prismaDouble.adoptionApplication.findMany).toHaveBeenCalled();
    });
  });

  describe("changing application status (ADMIN, COORDINATOR)", () => {
    // SUBMITTED to UNDER_REVIEW is a legal transition, so only authorization
    // decides between the refusals and the admission below.
    const input = {
      id: SUBMITTED_APPLICATION.id,
      status: "UNDER_REVIEW" as const,
      seen: { status: "SUBMITTED" as const, adminReviewNotes: "" },
    };

    beforeEach(() => {
      givenPersistedApplication();
    });

    it("refuses an anonymous caller without throwing", async () => {
      // This action returns a result object rather than throwing, so a caller
      // that only checked for exceptions would read the refusal as success.
      // The reason is pinned too: `success: false` alone is also what an
      // action that crashed after skipping the check would return.
      await expect(updateApplicationStatus(input)).resolves.toMatchObject({
        success: false,
        error: expect.stringMatching(/sign in/i),
      });
      expect(databaseCalls()).toBe(0);
    });

    it("refuses a STAFF member, who may read but not decide", async () => {
      await signInAs("STAFF");

      const result = await updateApplicationStatus(input);

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/not authorized/i);
      expect(databaseCalls()).toBe(0);
    });

    it("admits a COORDINATOR", async () => {
      const coordinator = await signInAs("COORDINATOR");

      const result = await updateApplicationStatus(input);

      // Success, not merely "no authorization error". That weaker assertion
      // passed while this action failed on `findUnique is not a function`.
      expect(result).toEqual({ success: true });
      // The write went through the transaction, conditional on the status and notes read.
      expect(prismaDouble.adoptionApplication.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: input.id, status: "SUBMITTED", adminReviewNotes: null },
          data: expect.objectContaining({ status: "UNDER_REVIEW" }),
        })
      );
      expect(getAuditLogs(10)).toContainEqual(
        expect.objectContaining({
          action: "APPLICATION_STATUS_UNDER_REVIEW",
          entityId: input.id,
          actorId: coordinator.id,
        })
      );
    });
  });

  describe("deleting an application (ADMIN only)", () => {
    beforeEach(() => {
      givenPersistedApplication();
    });

    it("refuses a COORDINATOR, who may decide but not erase", async () => {
      await signInAs("COORDINATOR");

      const result = await deleteApplication(SUBMITTED_APPLICATION.id);

      expect(result).toEqual({ success: false, error: expect.stringMatching(/not authorized/i) });
      expect(databaseCalls()).toBe(0);
    });

    it("admits an ADMIN", async () => {
      const admin = await signInAs("ADMIN");

      const result = await deleteApplication(SUBMITTED_APPLICATION.id);

      expect(result).toEqual({ success: true });
      expect(prismaDouble.adoptionApplication.delete).toHaveBeenCalledWith({
        where: { id: SUBMITTED_APPLICATION.id },
      });
      expect(getAuditLogs(10)).toContainEqual(
        expect.objectContaining({
          action: "APPLICATION_DELETED",
          entityId: SUBMITTED_APPLICATION.id,
          actorId: admin.id,
        })
      );
    });
  });

  describe("the session cookie the caller is known by", () => {
    const heldCookie = () => mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value;
    const holdCookie = (value: string) => mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, value);

    afterEach(() => {
      vi.useRealTimers();
    });

    it("leads to the member who signed in, and says nothing about them itself", async () => {
      // Through the app's own sign-in, so the cookie below is the one a browser gets.
      const password = "a-password-only-this-test-uses";
      await addAccount({ ...TEST_ADMIN, passwordHash: await hashPassword(password) });
      await startSession(TEST_ADMIN.email, password);

      expect(await getCurrentSession()).toMatchObject(TEST_ADMIN);
      // A random token and its signature. There is no role in it to edit.
      expect(heldCookie()).toMatch(/^[A-Za-z0-9]{32}\.[A-Za-z0-9+/]{43}=$/);
    });

    it("refuses another member's session token without its own signature", async () => {
      givenPersistedApplication();
      await signInAs("ADMIN");
      const adminCookie = heldCookie();
      const [adminToken] = adminCookie.split(".");
      await signInAs("STAFF");
      const staffCookie = heldCookie();
      const [, staffSignature] = staffCookie.split(".");

      // Taking an administrator's token, read out of the session table say, is the
      // privilege escalation the signature exists to stop.
      for (const forged of [`${adminToken}.${staffSignature}`, adminToken]) {
        holdCookie(forged);
        await expect(deleteApplication(SUBMITTED_APPLICATION.id)).resolves.toMatchObject({
          success: false,
          error: expect.stringMatching(/sign in/i),
        });
      }
      expect(databaseCalls()).toBe(0);

      // Both sessions were live throughout.
      holdCookie(staffCookie);
      await expect(getApplications()).resolves.toBeInstanceOf(Array);
      holdCookie(adminCookie);
      await expect(deleteApplication(SUBMITTED_APPLICATION.id)).resolves.toEqual({ success: true });
    });

    it("refuses a session 24 hours after sign-in, however recently it was used", async () => {
      const oneDay = 24 * 60 * 60 * 1000;
      const signedInAt = Date.now();
      vi.setSystemTime(signedInAt);
      await signInAs("ADMIN");

      vi.setSystemTime(signedInAt + oneDay - 60_000);
      await expect(getApplications()).resolves.toBeInstanceOf(Array);

      vi.setSystemTime(signedInAt + oneDay + 1);
      await expect(getApplications()).rejects.toThrow(/sign in/i);
    });

    it("treats an unreadable cookie as signed out rather than erroring", async () => {
      // Signed in first, so the caller is refused only if this is the cookie the app reads.
      await signInAs("ADMIN");
      await expect(getApplications()).resolves.toBeInstanceOf(Array);

      holdCookie("not-a-session-cookie");

      await expect(getApplications()).rejects.toThrow(/sign in/i);
    });
  });

  describe("rate limiting on the public entry points", () => {
    it("stops a burst of failed logins within the sliding window", async () => {
      const { checkRateLimit } = await import("@/lib/security/rateLimit");

      // Mirrors `loginAction`'s own budget of 5 per minute per email.
      const outcomes = Array.from({ length: 6 }, () =>
        checkRateLimit("login:attacker@example.com", 5, 60_000)
      );

      expect(outcomes.slice(0, 5).every((r) => r.success)).toBe(true);
      expect(outcomes[5].success).toBe(false);
      expect(outcomes[5].retryAfterSeconds).toBeGreaterThan(0);
    });

    it("budgets each identity separately", async () => {
      const { checkRateLimit } = await import("@/lib/security/rateLimit");

      Array.from({ length: 5 }, () => checkRateLimit("login:victim@example.com", 5, 60_000));

      // Otherwise one attacker could lock every other staff member out.
      expect(checkRateLimit("login:someone-else@example.com", 5, 60_000).success).toBe(true);
    });
  });
});
