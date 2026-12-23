import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { mockCookieStore } from "../setup/nextMocks";
import { signInAs } from "../setup/authSession";
import { STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { ROLES, type Role } from "@/lib/security/permissions";

/**
 * The proxy asks the section table who may open /admin/members.
 *
 * It kept its own `MANAGE_MEMBERS` rule, so widening the section in the table (to
 * `VIEW_MEMBERS`, say) would have left the proxy refusing members the nav and the page
 * gate admit. Here the table is widened to STAFF; the proxy before 2026-10-19 still
 * refused STAFF, so the first case fails against it.
 */
vi.mock("@/lib/security/adminSections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/adminSections")>();
  return {
    ...actual,
    canOpenAdminSection: (role: string | null | undefined, href: string) =>
      (href === "/admin/members" && role === ROLES.STAFF) ||
      actual.canOpenAdminSection(role, href as Parameters<typeof actual.canOpenAdminSection>[1]),
  };
});

import { proxy } from "@/proxy";

async function requestFrom(role: Role): Promise<NextRequest> {
  await signInAs(role);
  const cookie = mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value;
  return new NextRequest("http://localhost:3000/admin/members", {
    headers: { cookie: `${STAFF_SESSION_COOKIE_NAME}=${encodeURIComponent(cookie)}` },
  });
}

describe("proxy and the section table", () => {
  it("admits whoever the table opens the section to", async () => {
    const res = await proxy(await requestFrom(ROLES.STAFF));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBeNull();
  });

  it("refuses whoever the table does not", async () => {
    // Also what shows the request above carried a session the proxy reads.
    expect((await proxy(await requestFrom(ROLES.CONTENT_EDITOR))).status).toBe(403);
  });
});
