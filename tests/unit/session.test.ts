import { describe, it, expect, beforeEach } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { signInAs, signOut, TEST_ADMIN } from "../setup/authSession";
import { mockCookieStore, mockRequestHeaders } from "../setup/nextMocks";
import { signPayload, verifySignature } from "@/lib/security/crypto";
import { ROLES } from "@/lib/security/permissions";
import { getCurrentSession, startSession } from "@/lib/security/session";
import { sealSponsorSession, unsealSponsorSession } from "@/lib/security/sponsorSession";
import { getStaffAuth, readStaffSession, STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";

/**
 * What a staff session cookie is worth.
 *
 * It is `<token>.<signature>`, and the token names a row in the session store. These cases sign a
 * member in for real and then change one thing. `signInAs` throws unless the app reads the session
 * back first, so a null after it is about that change.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Seeded, with a published password, which sign-in refuses only in production. */
const SEEDED_ADMIN = { id: "usr-admin-01", email: "admin@hopeforstrays.org", password: "admin123" };
const SEEDED_COORDINATOR_ID = "usr-coord-01";

/** What a session row holds, as the store returns it. */
interface SessionRow {
  token: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const store = async () => (await getStaffAuth().$context).adapter;

async function sessionRowsOf(userId: string): Promise<SessionRow[]> {
  return (await store()).findMany<SessionRow>({ model: "session", where: [{ field: "userId", value: userId }] });
}

/** Moves a session back in time, as if it had started `ms` earlier. */
async function ageSession(row: SessionRow, ms: number): Promise<void> {
  const earlier = (date: Date) => new Date(date.getTime() - ms);
  await (await store()).update({
    model: "session",
    where: [{ field: "token", value: row.token }],
    update: {
      createdAt: earlier(row.createdAt),
      updatedAt: earlier(row.updatedAt),
      expiresAt: earlier(row.expiresAt),
    },
  });
}

function staffCookie(): string {
  const value = mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value;
  if (!value) throw new Error("Nobody is signed in.");
  return value;
}

const sendStaffCookie = (value: string) => mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, value);

/** `text` with the character at `index` replaced by another one. */
const changedAt = (text: string, index: number) =>
  text.slice(0, index) + (text[index] === "A" ? "B" : "A") + text.slice(index + 1);

/** The cookie staff carried before Better Auth, signed exactly as that build signed it. */
function retiredCookie(): string {
  const claims = { ...TEST_ADMIN, role: ROLES.SUPER_ADMIN, expiresAt: Date.now() + DAY };
  const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return `${payload}.${signPayload(payload)}`;
}

describe("a staff session cookie that was altered or forged signs nobody in", () => {
  beforeEach(async () => {
    await signInAs(TEST_ADMIN);
  });

  it.each<[string, (token: string, signature: string) => string | Promise<string>]>([
    ["one changed character in the token", (token, signature) => `${changedAt(token, 5)}.${signature}`],
    ["one changed character in the signature", (token, signature) => `${token}.${changedAt(signature, 5)}`],
    ["no signature", (token) => token],
    ["an empty signature", (token) => `${token}.`],
    [
      "a signature by another secret",
      async (token) => `${token}.${await makeSignature(token, "a-different-secret-of-at-least-32-characters")}`,
    ],
    ["another token under the same signature", (_token, signature) => `${"A".repeat(32)}.${signature}`],
  ])("%s", async (_label, forge) => {
    const [token, signature] = staffCookie().split(".");
    sendStaffCookie(await forge(token, signature));

    expect(await getCurrentSession()).toBeNull();
  });

  // Null, not an error: an unreadable cookie is nobody's, and says nothing about the database.
  it.each(["singleparttoken", "one.two.three", ".", "null", "undefined", "%E0%A4%A", "a; b=c"])(
    "the malformed value %j",
    async (value) => {
      sendStaffCookie(value);

      expect(await getCurrentSession()).toBeNull();
    }
  );
});

describe("another kind of cookie signs no member in", () => {
  it("refuses a sponsor's session in the staff cookie", async () => {
    await signInAs(TEST_ADMIN);
    const sponsorCookie = sealSponsorSession({
      sponsorId: TEST_ADMIN.id,
      email: TEST_ADMIN.email,
      name: TEST_ADMIN.name,
    });
    expect(unsealSponsorSession(sponsorCookie)).not.toBeNull();

    sendStaffCookie(sponsorCookie);

    expect(await getCurrentSession()).toBeNull();
  });

  // Some are still in browsers, with a good signature, and SESSION_SECRET is not rotated. It names an
  // ACTIVE Super Admin here, so only the change of mechanism refuses it.
  it.each([
    ["under its own name", "hope_shelter_session"],
    ["under the new name", STAFF_SESSION_COOKIE_NAME],
  ])("refuses the validly signed cookie of the old mechanism %s", async (_label, name) => {
    await signInAs({ ...TEST_ADMIN, role: ROLES.SUPER_ADMIN });
    const cookie = retiredCookie();
    const [payload, signature] = cookie.split(".");
    expect(verifySignature(payload, signature)).toBe(true);

    mockCookieStore.clear();
    mockCookieStore.seed(name, cookie);

    expect(await getCurrentSession()).toBeNull();
  });
});

describe("a staff session lasts as long as its row", () => {
  it("ends when its row is deleted, though the cookie is unchanged", async () => {
    await signInAs(TEST_ADMIN);
    const cookie = staffCookie();

    await signOut();
    // A copy of the cookie, as somebody who had taken it would hold.
    sendStaffCookie(cookie);

    expect(await sessionRowsOf(TEST_ADMIN.id)).toEqual([]);
    expect(await getCurrentSession()).toBeNull();
  });

  it("ends 24 hours after sign-in, and using it at hour 23 adds nothing", async () => {
    await startSession(SEEDED_ADMIN.email, SEEDED_ADMIN.password);
    const [atSignIn] = await sessionRowsOf(SEEDED_ADMIN.id);
    // In whole seconds: the two times are read a moment apart.
    expect(Math.round((atSignIn.expiresAt.getTime() - atSignIn.createdAt.getTime()) / 1000)).toBe(DAY / 1000);

    await ageSession(atSignIn, 23 * HOUR);
    const [atHour23] = await sessionRowsOf(SEEDED_ADMIN.id);
    expect((await getCurrentSession())?.expiresAt).toBe(atHour23.expiresAt.getTime());
    // The use above left the row's end where it was.
    expect(await sessionRowsOf(SEEDED_ADMIN.id)).toEqual([atHour23]);

    await ageSession(atHour23, HOUR + 1000);
    expect(await getCurrentSession()).toBeNull();
  });
});

describe("what a session read gives out", () => {
  const KEYS = ["email", "expiresAt", "id", "name", "role"];

  it("is who is signed in, and never the session token", async () => {
    await signInAs(TEST_ADMIN);
    const [{ token, expiresAt }] = await sessionRowsOf(TEST_ADMIN.id);
    expect(staffCookie()).toContain(token);

    const session = await getCurrentSession();

    expect(session).toEqual({ ...TEST_ADMIN, expiresAt: expiresAt.getTime() });
    expect(Object.keys(session ?? {}).sort()).toEqual(KEYS);
    expect(JSON.stringify(session)).not.toContain(token);
    // What proxy.ts reads, one level down.
    expect(JSON.stringify(await readStaffSession(staffCookie()))).not.toContain(token);
  });

  it("is the same at sign-in, whose answer goes to the browser", async () => {
    const started = await startSession(SEEDED_ADMIN.email, SEEDED_ADMIN.password);
    if (!started.ok) throw new Error(`The seeded sign-in was refused: ${started.reason}`);
    const [{ token }] = await sessionRowsOf(SEEDED_ADMIN.id);

    expect(Object.keys(started.user).sort()).toEqual(KEYS);
    expect(JSON.stringify(started)).not.toContain(token);
  });

  // Folding VOLUNTEER onto STAFF would let it read applications.
  it.each([ROLES.VOLUNTEER, ROLES.ADMIN])("has the stored role %s, not the one it is an alias of", async (role) => {
    await signInAs(role);

    expect((await getCurrentSession())?.role).toBe(role);
  });
});

describe("what signing in writes", () => {
  it("keeps neither the member's address nor their browser", async () => {
    mockRequestHeaders().set("x-forwarded-for", "203.0.113.9");
    mockRequestHeaders().set("user-agent", "Mozilla/5.0 (test browser)");

    await startSession(SEEDED_ADMIN.email, SEEDED_ADMIN.password);

    const rows = await sessionRowsOf(SEEDED_ADMIN.id);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("203.0.113.9");
    expect(rows[0]).toMatchObject({ userAgent: "" });
  });

  it("ends the session this browser already had, whoever's it was", async () => {
    // Overwritten and left alone, it would outlive the next sign-out, which ends only the newest.
    const earlier = await signInAs(ROLES.VOLUNTEER);
    const before = staffCookie();

    await startSession(SEEDED_ADMIN.email, SEEDED_ADMIN.password);

    expect(await sessionRowsOf(earlier.id)).toEqual([]);
    expect(await readStaffSession(before)).toBeNull();
    expect((await getCurrentSession())?.id).toBe(SEEDED_ADMIN.id);
  });

  it("leaves that session alone when the new sign-in is refused", async () => {
    const earlier = await signInAs(ROLES.VOLUNTEER);

    expect(await startSession(SEEDED_ADMIN.email, "not-the-password")).toMatchObject({ ok: false });

    expect((await getCurrentSession())?.id).toBe(earlier.id);
  });

  it("deletes that member's expired sessions, and nobody else's", async () => {
    const { internalAdapter } = await getStaffAuth().$context;
    const start = async (userId: string) => (await internalAdapter.createSession(userId)) as SessionRow;
    const expired = await start(SEEDED_ADMIN.id);
    const live = await start(SEEDED_ADMIN.id);
    const someoneElses = await start(SEEDED_COORDINATOR_ID);
    await ageSession(expired, DAY + HOUR);
    await ageSession(someoneElses, DAY + HOUR);

    const started = await startSession(SEEDED_ADMIN.email, SEEDED_ADMIN.password);

    expect(started.ok).toBe(true);
    const tokens = (await sessionRowsOf(SEEDED_ADMIN.id)).map(({ token }) => token);
    expect(tokens).toHaveLength(2);
    expect(tokens).toContain(live.token);
    expect(tokens).not.toContain(expired.token);
    expect((await sessionRowsOf(SEEDED_COORDINATOR_ID)).map(({ token }) => token)).toEqual([someoneElses.token]);
  });
});

describe("the library's own updateUser", () => {
  async function updateOwnUser(body: Record<string, unknown>): Promise<unknown> {
    const headers = new Headers({ cookie: `${STAFF_SESSION_COOKIE_NAME}=${encodeURIComponent(staffCookie())}` });
    return getStaffAuth().api.updateUser({ body, headers });
  }

  it.each([
    ["role", ROLES.SUPER_ADMIN],
    ["status", "SUSPENDED"],
  ])("cannot change a member's own %s", async (field, value) => {
    const before = await signInAs(ROLES.STAFF);
    // It does work for this session, so the refusal below is about the field.
    await updateOwnUser({ name: "Renamed" });
    expect((await getCurrentSession())?.name).toBe("Renamed");

    await expect(updateOwnUser({ [field]: value })).rejects.toThrow(/not allowed/);

    const user = await (await store()).findOne({ model: "user", where: [{ field: "id", value: before.id }] });
    expect(user).toMatchObject({ role: ROLES.STAFF, status: "ACTIVE" });
  });
});
