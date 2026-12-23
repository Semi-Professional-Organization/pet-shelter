import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import { loginAction, logoutAction } from "@/actions/auth";
import { acceptInvitation } from "@/actions/members";
import { getAuditLogs, resetAuditLogs } from "@/lib/domain/auditLog";
import { hashPassword } from "@/lib/security/crypto";
import { ROLES } from "@/lib/security/rbac";
import { getCurrentSession } from "@/lib/security/session";
import { getStaffAuth, STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { isPublishedStaffPassword, PUBLISHED_STAFF_PASSWORDS } from "@/lib/security/publishedPasswords";
import { addAccount } from "../../setup/authSession";
import { mockCookieStore } from "../../setup/nextMocks";

/**
 * A password this public repository has published for a staff account is not a
 * credential in production — whichever store vouches for the account.
 *
 * Production was seeded on 2026-08-15 with the accounts `prisma/seed.ts` defines, and used to
 * answer from an in-memory copy of them when no database was reachable. Both admitted
 * `admin@hopeforstrays.org` / `admin123` as SUPER_ADMIN. See
 * `tasks/decisions/2026-09-16-a-published-password-is-refused-not-the-account.md`.
 */

const ROOT = join(__dirname, "..", "..", "..");
const REAL_PASSWORD = "CorrectHorseBattery1";

const DIRECTOR = {
  id: "usr-real-01",
  email: "director@hopeforstrays.org",
  name: "Real Director",
  role: ROLES.SUPER_ADMIN,
};

describe("isPublishedStaffPassword", () => {
  it("covers every password a staff seed in this repository publishes", () => {
    // `src/lib/server/userStore.ts` keeps only the hashes now; which password each of its
    // accounts has is checked against the same list in tests/unit/demoSeedPasswordHashes.test.ts.
    const published = ["prisma/seed.ts", "src/app/admin/login/page.tsx"].flatMap((file) =>
      [...readFileSync(join(ROOT, file), "utf8").matchAll(/\b(?:password|initialPassword|pass):\s*"([^"]+)"/g)].map(
        (match) => match[1]
      )
    );

    // Named, so a seed that publishes a new password fails with the password in the message.
    expect([...new Set(published)].filter((password) => !isPublishedStaffPassword(password))).toEqual([]);
    // At least five seeded passwords across the two files. A scan that matched nothing would
    // pass the line above vacuously.
    expect(new Set(published).size).toBeGreaterThanOrEqual(5);
  });

  it("still covers vol123, which the seed dropped after production had been seeded with it", () => {
    // prisma/seed.ts seeded volunteer@hopeforstrays.org / vol123 from e0884e9 (2026-08-15)
    // until fb61945 (2026-09-02). Deleting it from the seed unpublished nothing.
    expect(isPublishedStaffPassword("vol123")).toBe(true);
  });

  it("matches the copy the lockdown runbook's password-hash command refuses", () => {
    // The runbook's command must run before this module is deployed, so it carries its own
    // list. A password added here and not there would let an operator create a Super Admin
    // that production then refuses at sign-in.
    const runbook = readFileSync(join(ROOT, "docs/runbooks/RUNBOOK_PRODUCTION_STAFF_ACCOUNT_LOCKDOWN.md"), "utf8");
    const literal = runbook.match(/\[((?:"[^"]+",?)+)\]\.includes\(p\)/);

    expect(literal, "the hash command's refusal list was not found").not.toBeNull();
    const copy = [...(literal?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    expect([...copy].sort()).toEqual([...PUBLISHED_STAFF_PASSWORDS].sort());
  });

  it("does not refuse an ordinary password", () => {
    expect(isPublishedStaffPassword(REAL_PASSWORD)).toBe(false);
    expect(isPublishedStaffPassword("Admin123")).toBe(false);
  });
});

/** Every session the auth store holds, whoever it belongs to. */
async function sessionRows(): Promise<unknown[]> {
  const { adapter } = await getStaffAuth().$context;
  return adapter.findMany({ model: "session" });
}

describe("loginAction in production", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Proves the credentials open an account, so that production is all that refuses them afterwards.
   * It also builds the auth object, which production will not build without a database: from there on
   * the in-memory store stands in for the production one.
   */
  async function enterProductionAfterSigningInWith(credentials: { email: string; password: string }) {
    expect((await loginAction(credentials)).success).toBe(true);
    await logoutAction();
    expect(await sessionRows()).toEqual([]);
    resetAuditLogs();
    vi.stubEnv("NODE_ENV", "production");
  }

  // vol123 has not been in the seed since fb61945, and production was seeded with it before that.
  it.each([
    ["the seeded Super Admin", { email: "admin@hopeforstrays.org", password: "admin123" }],
    ["the retired volunteer account", { email: "volunteer@hopeforstrays.org", password: "vol123" }],
  ])("refuses the published password of %s before it looks at the account", async (_label, credentials) => {
    await addAccount({
      id: "usr-vol-01",
      email: "volunteer@hopeforstrays.org",
      name: "Seeded Volunteer",
      role: ROLES.VOLUNTEER,
      passwordHash: await hashPassword("vol123"),
    });
    await enterProductionAfterSigningInWith(credentials);
    const signInEmail = vi.spyOn(getStaffAuth().api, "signInEmail");
    const scrypt = vi.spyOn(crypto, "scrypt");

    const res = await loginAction(credentials);

    // The ordinary message: the refusal tells a caller nothing the repo does not.
    expect(res).toEqual({
      success: false,
      error: "Invalid staff email or password. Please check your credentials.",
    });
    // So the response cannot depend on whether the account exists.
    expect(signInEmail).not.toHaveBeenCalled();
    expect(scrypt).not.toHaveBeenCalled();
    expect(await sessionRows()).toEqual([]);
    expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
    expect(await getCurrentSession()).toBeNull();
    expect(getAuditLogs()).toMatchObject([
      {
        actorId: "anonymous",
        actorEmail: credentials.email,
        action: "AUTH_LOGIN_FAILED",
        details: { reason: "Published staff password refused in production" },
      },
    ]);
  });

  it("still admits a password that was never published", async () => {
    await addAccount({ ...DIRECTOR, passwordHash: await hashPassword(REAL_PASSWORD) });
    vi.stubEnv("NODE_ENV", "production");

    const res = await loginAction({ email: DIRECTOR.email, password: REAL_PASSWORD });

    expect(res.success).toBe(true);
    expect((await getCurrentSession())?.id).toBe(DIRECTOR.id);
  });

  it("opens no in-memory account when production has no database, whatever the password", async () => {
    await addAccount({ ...DIRECTOR, passwordHash: await hashPassword(REAL_PASSWORD) });
    const credentials = { email: DIRECTOR.email, password: REAL_PASSWORD };
    await enterProductionAfterSigningInWith(credentials);
    vi.stubEnv("SESSION_SECRET", crypto.randomBytes(32).toString("hex"));
    vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomBytes(32).toString("hex"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    // A server that starts in production, over the same in-memory store.
    vi.resetModules();
    const production = await import("@/actions/auth");
    const res = await production.loginAction(credentials);

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Sign-in is unavailable/);
    expect(await sessionRows()).toEqual([]);
    expect(mockCookieStore.has(STAFF_SESSION_COOKIE_NAME)).toBe(false);
    expect(log).toHaveBeenCalled();
  });
});

describe("a published password cannot be set, in any environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // "is refused at self-registration" stood here. Self-registration is gone (#322): the public
  // form records an access request, which takes no password at all, so there is nothing to
  // refuse there. A requester chooses a password only by redeeming the invitation an approval
  // sends, and that is the case below. That a password sent to the request form is ignored is
  // pinned in tests/unit/auth.test.ts ("ignores a legacy invite code, password and role").
  it("is refused when an invitation is redeemed", async () => {
    const res = await acceptInvitation({
      email: "invitee@hopeforstrays.org",
      token: "any-token",
      password: "admin123",
      confirmPassword: "admin123",
    });

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/published/i);
  });
});
