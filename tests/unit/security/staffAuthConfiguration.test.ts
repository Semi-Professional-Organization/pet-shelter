import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { hashPassword } from "@/lib/security/crypto";
import { DEV_SECRET_DEFAULTS } from "@/lib/security/secrets";
import { INITIAL_STAFF_USERS } from "@/lib/server/userStore";

/**
 * What staff sign-in does when its configuration is wrong. `src/lib/server/auth.ts` chooses its store
 * as it loads, so each test loads a fresh copy under the environment it is about.
 */

const MEMBER = {
  id: "usr-real-01",
  email: "director@shelter.example",
  name: "Real Director",
  role: "SUPER_ADMIN",
  status: "ACTIVE",
  emailVerified: false,
  image: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};
const PASSWORD = "CorrectHorseBattery1";

/** A database holding MEMBER, as far as a sign-in asks it anything. */
const db = vi.hoisted(() => ({
  user: { findFirst: vi.fn() },
  authAccount: { findMany: vi.fn() },
  authSession: {
    create: async ({ data }: { data: Record<string, unknown> }) => data,
    deleteMany: async () => ({ count: 0 }),
  },
  $transaction: async (run: (tx: unknown) => unknown) => run(db),
}));
vi.mock("@/lib/server/prisma", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/prisma")>()),
  prisma: db,
}));

const OUR_SECRET = "6d0e7b92c4f1583ab7d29e40c6f8135a92be07d4c1f36a58";
const OTHER_SECRET = "e19c5a80d7364bf2a6c40d9137e85bf20c9a4e61d8b7f35a";

/** A production that is configured correctly. */
const PRODUCTION = {
  NODE_ENV: "production",
  SESSION_SECRET: "b41f8c02d97e653a1cf0a8b25d6e34917fa0c8b3e25d71f4",
  BETTER_AUTH_SECRET: OUR_SECRET,
  DATABASE_URL: "postgresql://user:pw@db.example/pet_shelter",
};

async function loadStaffAuth(environment: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
  const auth = await import("@/lib/server/auth");
  // From the same load, or `instanceof` would compare two copies of the class.
  const { SessionCheckUnavailableError } = await import("@/lib/security/rbac");
  return { ...auth, SessionCheckUnavailableError };
}

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  logged = vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
  db.user.findFirst.mockReset().mockResolvedValue(MEMBER);
  db.authAccount.findMany.mockReset().mockResolvedValue([
    {
      id: `cred_${MEMBER.id}`,
      userId: MEMBER.id,
      accountId: MEMBER.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
      createdAt: MEMBER.createdAt,
      updatedAt: MEMBER.updatedAt,
    },
  ]);
});

describe("a production with a bad BETTER_AUTH_SECRET", () => {
  it("signs a member in when the secret is good", async () => {
    const auth = await loadStaffAuth(PRODUCTION);

    await expect(auth.startStaffSession(MEMBER.email, PASSWORD)).resolves.toMatchObject({
      ok: true,
      session: { id: MEMBER.id },
    });
  });

  it.each([
    ["unset", undefined],
    ["too short", "jkmpq2"],
    ["the development default", DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET],
  ])("still loads when it is %s, and only sign-in and sessions are unavailable", async (_label, secret) => {
    // Every public page loads this module through the DAL, so a throw here would take them all down.
    const auth = await loadStaffAuth({ ...PRODUCTION, BETTER_AUTH_SECRET: secret });

    await expect(auth.startStaffSession(MEMBER.email, PASSWORD)).rejects.toBeInstanceOf(
      auth.SessionCheckUnavailableError
    );
    // Not null: that would say nobody is signed in, and the console signs out on it.
    await expect(auth.readStaffSession(`token.${Buffer.alloc(32).toString("base64")}`)).rejects.toBeInstanceOf(
      auth.SessionCheckUnavailableError
    );

    expect(db.user.findFirst).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("Staff sign-in is unavailable"),
      expect.objectContaining({ name: "SecretConfigurationError" })
    );
    // `inspect`, as the console prints it: `JSON.stringify` drops an Error's message.
    if (secret) expect(inspect(logged.mock.calls, { depth: 10 })).not.toContain(secret);
  });
});

describe("a production with no DATABASE_URL", () => {
  const SEEDED_PASSWORDS: Record<string, string> = {
    "admin@hopeforstrays.org": "admin123",
    "coordinator@hopeforstrays.org": "coord123",
    "animals@hopeforstrays.org": "animal123",
    "content@hopeforstrays.org": "content123",
    "staff@hopeforstrays.org": "staff123",
  };

  it.each(INITIAL_STAFF_USERS.map(({ email }) => email))(
    "does not sign in %s, nor honour a session of theirs",
    async (email) => {
      const offline = { ...PRODUCTION, DATABASE_URL: undefined };
      const development = await loadStaffAuth({ ...offline, NODE_ENV: "development" });
      const started = await development.startStaffSession(email, SEEDED_PASSWORDS[email]);
      if (!started.ok) throw new Error(`The seeded password was refused in development: ${started.reason}`);
      await expect(development.readStaffSession(started.cookieValue)).resolves.toMatchObject({ email });

      // The same secret and the same store: only the environment has changed.
      const production = await loadStaffAuth(offline);

      await expect(production.startStaffSession(email, SEEDED_PASSWORDS[email])).rejects.toBeInstanceOf(
        production.SessionCheckUnavailableError
      );
      await expect(production.readStaffSession(started.cookieValue)).rejects.toBeInstanceOf(
        production.SessionCheckUnavailableError
      );
      // The log has to say which setting is missing.
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining("Staff sign-in is unavailable"),
        expect.objectContaining({ name: "DatabaseNotConfiguredError" })
      );
    }
  );
});

describe("a production whose NEXT_PUBLIC_APP_URL is not a usable address", () => {
  // It is for links in emails. It has never been able to stop anybody signing in.
  it.each(["shelter.example", "ftp://shelter.example", "not a url"])("signs a member in when it is %j", async (url) => {
    const auth = await loadStaffAuth({ ...PRODUCTION, NEXT_PUBLIC_APP_URL: url });

    await expect(auth.startStaffSession(MEMBER.email, PASSWORD)).resolves.toMatchObject({ ok: true });
  });
});

describe("the variables the library reads for itself", () => {
  it("do not replace the secret `secrets.ts` checked", async () => {
    const auth = await loadStaffAuth({
      BETTER_AUTH_SECRET: OUR_SECRET,
      // Its own format: a version, then the secret.
      BETTER_AUTH_SECRETS: `2:${OTHER_SECRET}`,
      AUTH_SECRET: OTHER_SECRET,
    });

    const started = await auth.startStaffSession("admin@hopeforstrays.org", "admin123");
    if (!started.ok) throw new Error(`The seeded admin was refused: ${started.reason}`);
    const [token] = started.cookieValue.split(".");

    expect(started.cookieValue).toBe(`${token}.${await makeSignature(token, OUR_SECRET)}`);
    await expect(auth.readStaffSession(started.cookieValue)).resolves.not.toBeNull();
    await expect(
      auth.readStaffSession(`${token}.${await makeSignature(token, OTHER_SECRET)}`)
    ).resolves.toBeNull();
  });
});
