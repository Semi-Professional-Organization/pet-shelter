import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy, config } from "@/proxy";
import { mockCookieStore } from "../setup/nextMocks";
import { addAccount, identityForRole, signInAs } from "../setup/authSession";
import { STAFF_SESSION_COOKIE_NAME, endStaffSession, getStaffAuth, readStaffSession } from "@/lib/server/auth";
import { requireAdminSection } from "@/lib/security/adminSectionGate";
import { SessionCheckUnavailableError } from "@/lib/security/rbac";
import { ROLES, USER_STATUSES, type Role } from "@/lib/security/permissions";
import { FORBIDDEN_COPY } from "@/lib/presentation/accessDenialCopy";

/**
 * The proxy is the only thing that can attach a real HTTP status to an
 * unauthorized admin request — a page calling `forbidden()` has already begun
 * streaming a 200. These cases pin what it answers and what it leaves to the page.
 *
 * The page's half is asked through `requireAdminSection`, the gate every section's page
 * calls (`adminSectionPages.test.ts` pins that). With no database, both read one store.
 */

const MEMBERS = "/admin/members";
const PAGE_401 = { digest: "NEXT_HTTP_ERROR_FALLBACK;401" };
const PAGE_403 = { digest: "NEXT_HTTP_ERROR_FALLBACK;403" };

/** Signs in and returns the cookie the browser then holds. */
async function cookieFor(role: Role): Promise<string> {
  await signInAs(role);
  return mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value;
}

/** A request as a browser sends it: the cookie's value is encoded, as Next writes it. */
function request(path: string, cookie?: string, method = "GET"): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: cookie ? { cookie: `${STAFF_SESSION_COOKIE_NAME}=${encodeURIComponent(cookie)}` } : {},
  });
}

/** What the proxy did: passed the request on, sent it elsewhere, or answered with a status. */
async function answerTo(req: NextRequest): Promise<string | number> {
  const res = await proxy(req);
  if (res.headers.get("x-middleware-next") === "1") return "passed on";
  const target = res.headers.get("location");
  return target ? `${res.status} to ${new URL(target).pathname}` : res.status;
}

const SIGN_IN_FORM = "307 to /admin/login";

/** Changes one character, away from the end: the last one of the signature does not always count. */
function changeCharacterAt(cookie: string, index: number): string {
  return cookie.slice(0, index) + (cookie[index] === "a" ? "b" : "a") + cookie.slice(index + 1);
}

const STAFF_MEMBER = identityForRole(ROLES.STAFF);

const suspendStaffMember = () => addAccount({ ...STAFF_MEMBER, status: USER_STATUSES.SUSPENDED });

/**
 * Every way a cookie stops being honoured. Each is done to a signed-in STAFF member's cookie and
 * returns the one their browser then sends; `status` is what the session's store says of it.
 */
const NOT_HONOURED: { name: string; status: string | null; spoil: (cookie: string) => Promise<string> }[] = [
  {
    name: "an expired session",
    status: null,
    spoil: async (cookie) => {
      const { adapter } = await getStaffAuth().$context;
      await adapter.update({
        model: "session",
        where: [{ field: "userId", value: STAFF_MEMBER.id }],
        update: { expiresAt: new Date(Date.now() - 1000) },
      });
      return cookie;
    },
  },
  {
    name: "a deleted session",
    status: null,
    spoil: async (cookie) => {
      await endStaffSession(cookie);
      return cookie;
    },
  },
  {
    name: "a session token that was edited",
    status: null,
    spoil: async (cookie) => changeCharacterAt(cookie, 0),
  },
  {
    name: "a signature that was edited",
    status: null,
    spoil: async (cookie) => changeCharacterAt(cookie, cookie.indexOf(".") + 1),
  },
  {
    name: "a session token without its signature",
    status: null,
    spoil: async (cookie) => cookie.split(".")[0],
  },
  {
    name: "a suspended member with a session",
    status: USER_STATUSES.SUSPENDED,
    spoil: async (cookie) => {
      await suspendStaffMember();
      return cookie;
    },
  },
  {
    name: "a suspended member without a session",
    status: null,
    spoil: async (cookie) => {
      await suspendStaffMember();
      await endStaffSession(cookie);
      return cookie;
    },
  },
  {
    name: "a deleted member",
    status: null,
    spoil: async (cookie) => {
      const { adapter } = await getStaffAuth().$context;
      await adapter.delete({ model: "user", where: [{ field: "id", value: STAFF_MEMBER.id }] });
      return cookie;
    },
  },
];

/** The session store fails, as it does with the database down. */
async function breakSessionStore(): Promise<void> {
  const { internalAdapter } = await getStaffAuth().$context;
  vi.spyOn(internalAdapter, "findSession").mockRejectedValue(new Error("connection refused"));
  vi.spyOn(console, "error").mockImplementation(() => {});
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Proxy route guard", () => {
  describe("/admin/members", () => {
    it("sends a visitor with no session cookie to sign in", async () => {
      expect(await answerTo(request(MEMBERS))).toBe(SIGN_IN_FORM);
    });

    it("sends a browser that holds only the retired cookie to sign in", async () => {
      // What every staff browser held on the day sessions moved to the database.
      const req = new NextRequest(`http://localhost:3000${MEMBERS}`, {
        headers: { cookie: "hope_shelter_session=payload.signature" },
      });

      expect(await answerTo(req)).toBe(SIGN_IN_FORM);
    });

    it.each(NOT_HONOURED)("leaves $name to the page, which answers 401", async ({ status, spoil }) => {
      const cookie = await cookieFor(ROLES.STAFF);
      // While it is honoured, both refuse the role. After, neither 403 may come back.
      expect(await answerTo(request(MEMBERS, cookie))).toBe(403);
      await expect(requireAdminSection(MEMBERS)).rejects.toMatchObject(PAGE_403);

      const spoiled = await spoil(cookie);
      mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, spoiled);

      expect(await answerTo(request(MEMBERS, spoiled))).toBe("passed on");
      await expect(requireAdminSection(MEMBERS)).rejects.toMatchObject(PAGE_401);
      // Last, because reading an expired session deletes it.
      expect((await readStaffSession(spoiled))?.status ?? null).toBe(status);
    });

    it("leaves a suspended Super Admin to the page, which answers 401", async () => {
      const cookie = await cookieFor(ROLES.SUPER_ADMIN);
      await expect(requireAdminSection(MEMBERS)).resolves.toMatchObject({ role: ROLES.SUPER_ADMIN });

      await addAccount({ ...identityForRole(ROLES.SUPER_ADMIN), status: USER_STATUSES.SUSPENDED });

      expect(await answerTo(request(MEMBERS, cookie))).toBe("passed on");
      await expect(requireAdminSection(MEMBERS)).rejects.toMatchObject(PAGE_401);
    });

    it.each([
      ROLES.ANIMAL_MANAGER,
      ROLES.CONTENT_EDITOR,
      ROLES.VOLUNTEER_COORDINATOR,
      ROLES.STAFF,
    ])("returns 403 for %s", async (role) => {
      expect(await answerTo(request(MEMBERS, await cookieFor(role)))).toBe(403);
    });

    it.each([ROLES.COORDINATOR, ROLES.VOLUNTEER])(
      "returns 403 for the deprecated alias %s",
      async (role) => {
        expect(await answerTo(request(MEMBERS, await cookieFor(role)))).toBe(403);
      }
    );

    // The page gate is asked too: the proxy also passes on a cookie nobody honours.
    it.each([
      ["a SUPER_ADMIN", ROLES.SUPER_ADMIN],
      // A stored row may still carry the alias, and it may be the only administrator's.
      ["a member still stored as ADMIN", ROLES.ADMIN],
    ])("admits %s", async (_who, role) => {
      const cookie = await cookieFor(role);

      expect(await answerTo(request(MEMBERS, cookie))).toBe("passed on");
      await expect(requireAdminSection(MEMBERS)).resolves.toMatchObject({ role });
    });

    it("admits a member promoted since they signed in, with the same cookie", async () => {
      const cookie = await cookieFor(ROLES.STAFF);
      expect(await answerTo(request(MEMBERS, cookie))).toBe(403);

      await addAccount({ ...STAFF_MEMBER, role: ROLES.SUPER_ADMIN });

      expect(await answerTo(request(MEMBERS, cookie))).toBe("passed on");
      await expect(requireAdminSection(MEMBERS)).resolves.toMatchObject({ role: ROLES.SUPER_ADMIN });
    });

    it("refuses a member demoted since they signed in, with the same cookie", async () => {
      const cookie = await cookieFor(ROLES.SUPER_ADMIN);
      expect(await answerTo(request(MEMBERS, cookie))).toBe("passed on");

      await addAccount({ ...identityForRole(ROLES.SUPER_ADMIN), role: ROLES.STAFF });

      expect(await answerTo(request(MEMBERS, cookie))).toBe(403);
    });

    it("leaves the answer to the page when the session store cannot be read", async () => {
      const cookie = await cookieFor(ROLES.STAFF);
      expect(await answerTo(request(MEMBERS, cookie))).toBe(403);

      await breakSessionStore();

      expect(await answerTo(request(MEMBERS, cookie))).toBe("passed on");
      // Neither the sign-in form nor the 401 page: nothing says the session ended.
      await expect(requireAdminSection(MEMBERS)).rejects.toBeInstanceOf(SessionCheckUnavailableError);
    });

    it("guards nested paths under the prefix", async () => {
      expect(await answerTo(request(`${MEMBERS}/usr-1`, await cookieFor(ROLES.STAFF)))).toBe(403);
    });

    it("lets a Server Action answer for itself, signed out or refused", async () => {
      // Each members action re-checks the live role through the DAL and returns a refusal
      // the client can read. A redirect here had the browser re-POST to the sign-in page,
      // which answered "Server Action not found".
      const cookie = await cookieFor(ROLES.STAFF);
      expect(await answerTo(request(MEMBERS))).toBe(SIGN_IN_FORM);
      expect(await answerTo(request(MEMBERS, cookie))).toBe(403);

      expect(await answerTo(request(MEMBERS, undefined, "POST"))).toBe("passed on");
      expect(await answerTo(request(MEMBERS, cookie, "POST"))).toBe("passed on");
    });
  });

  describe("denial responses", () => {
    const deny = async () => proxy(request(MEMBERS, await cookieFor(ROLES.STAFF)));

    it("are HTML, uncacheable and non-indexable", async () => {
      const res = await deny();

      expect(res.status).toBe(403);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
    });

    it("send a refused member to /admin, which lands each role on a section it opens", async () => {
      // Was /admin/pets, which refuses every role this response is shown to except an
      // Animal Manager, so "Back to Admin" led to a second refusal.
      const body = await (await deny()).text();

      expect(body).toContain('href="/admin"');
      expect(body).not.toContain("/admin/pets");
    });

    it("say what the in-app 403 page says, and nothing about signing in again", async () => {
      // Two hand-kept copies of these words had drifted apart. The proxy reads the stored
      // role, so a changed role needs no new sign-in and advising one would be wrong.
      const body = await (await deny()).text();

      expect(body).toContain(FORBIDDEN_COPY.heading);
      expect(body).toContain(FORBIDDEN_COPY.body.replace("&", "&amp;"));
      expect(body).not.toMatch(/sign in again/i);
    });

    it("leak nothing about the protected resource", async () => {
      const body = await (await deny()).text();

      expect(body).toContain(FORBIDDEN_COPY.heading);
      expect(body).not.toMatch(/hopeforstrays\.org/);
      expect(body).not.toMatch(/lastLogin|inviteToken|passwordHash/i);
    });
  });

  describe("routes outside the matcher", () => {
    // The matcher already prevents these from reaching proxy in production;
    // the function must also be inert if one ever does.
    it.each(["/admin/login", "/admin/invite", "/admin/pets", "/pets", "/"])(
      "passes %s through untouched",
      async (path) => {
        expect(await answerTo(request(path))).toBe("passed on");
      }
    );
  });

  describe("matcher configuration", () => {
    it("covers the members route and its children only", () => {
      expect(config.matcher).toEqual(["/admin/members", "/admin/members/:path*"]);
    });
  });
});
