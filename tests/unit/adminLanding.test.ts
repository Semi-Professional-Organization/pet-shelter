import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { getLastRedirect, MockNavigationError, mockCookieStore } from "../setup/nextMocks";
import { signInAs } from "../setup/authSession";
import { STAFF_SESSION_COOKIE_NAME, endStaffSession } from "@/lib/server/auth";
import { getCurrentSession } from "@/lib/security/session";
import { ROLES, type Role } from "@/lib/security/permissions";

/**
 * Where a member lands on entering the admin console.
 *
 * Every sign-in used to push to `/admin/pets`, and `/admin` itself rendered the pet
 * inventory, so a new STAFF account's first screen was "Forbidden — permission
 * required" (observed in production on 2026-10-19). `/admin` now chooses the first
 * section the member's live role opens. These cases fail against that version:
 * it rendered for every role and redirected nobody.
 */

vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));

type LiveRow = { role: string; status: string; name: string; email: string };

async function liveRowIs(row: LiveRow | null): Promise<void> {
  const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
  vi.mocked(findMemberAuthStateById).mockResolvedValue(row);
}

function activeRow(role: string): LiveRow {
  return { role, status: "ACTIVE", name: "Test Member", email: "member@hopeforstrays.org" };
}

/**
 * Renders `/admin` and returns where it redirected, the interrupt it threw (the 401 page),
 * or the markup it rendered instead.
 */
async function enterConsole(): Promise<{ redirectedTo: string | null; interrupt: string | null; html: string | null }> {
  const { default: AdminIndexPage } = await import("@/app/admin/page");
  try {
    const element = (await AdminIndexPage()) as ReactElement;
    return { redirectedTo: null, interrupt: null, html: renderToStaticMarkup(element) };
  } catch (error) {
    if (error instanceof MockNavigationError) {
      return { redirectedTo: getLastRedirect(), interrupt: error.digest, html: null };
    }
    throw error;
  }
}

const UNAUTHORIZED = "NEXT_HTTP_ERROR_FALLBACK;401";

describe("/admin sends each member to the first section their role opens", () => {
  beforeEach(async () => {
    await liveRowIs(null);
  });

  it.each<[Role, string]>([
    [ROLES.STAFF, "/admin/applications"],
    [ROLES.VOLUNTEER_COORDINATOR, "/admin/applications"],
    [ROLES.CONTENT_EDITOR, "/admin/faqs"],
    [ROLES.ANIMAL_MANAGER, "/admin/pets"],
    [ROLES.SUPER_ADMIN, "/admin/pets"],
  ])("lands %s on %s", async (role, expected) => {
    await signInAs(role);
    await liveRowIs(activeRow(role));

    expect((await enterConsole()).redirectedTo).toBe(expected);
  });

  it.each<[Role, string]>([
    [ROLES.ADMIN, "/admin/pets"],
    [ROLES.COORDINATOR, "/admin/applications"],
  ])("lands a row still carrying the alias %s on %s", async (role, expected) => {
    await signInAs(role);
    await liveRowIs(activeRow(role));

    expect((await enterConsole()).redirectedTo).toBe(expected);
  });

  it("chooses from the live role, not the one the session was started with", async () => {
    // Demoted since signing in: every section's gate reads the member's row too.
    await signInAs(ROLES.SUPER_ADMIN);
    await liveRowIs(activeRow(ROLES.STAFF));

    expect((await enterConsole()).redirectedTo).toBe("/admin/applications");
  });

  it("tells a VOLUNTEER it has no section instead of sending it to one that refuses it", async () => {
    // Folded onto STAFF, as `normalizeRole` does for display, it would land on applications.
    // As stored it holds no permission at all.
    await signInAs(ROLES.VOLUNTEER);
    await liveRowIs(activeRow(ROLES.VOLUNTEER));

    const { redirectedTo, html } = await enterConsole();

    expect(redirectedTo).toBeNull();
    expect(html).toContain("Your account has no admin sections yet");
  });

  it("sends a visitor with no session to the sign-in form", async () => {
    // The front door's answer to nobody, not a "your session has ended" page for a
    // session that never existed.
    expect((await enterConsole()).redirectedTo).toBe("/admin/login");
  });

  // A cookie the DAL will not honour gets the 401 page, as on every section, rather than a
  // silent redirect to the sign-in form, which would give no reason.

  it("answers a suspended member with the 401 page", async () => {
    await signInAs(ROLES.SUPER_ADMIN);
    await liveRowIs({ ...activeRow(ROLES.SUPER_ADMIN), status: "SUSPENDED" });

    expect(await enterConsole()).toMatchObject({ interrupt: UNAUTHORIZED, redirectedTo: null });
  });

  it("answers a suspended member whose session was deleted with the 401 page", async () => {
    // Suspending deletes the sessions, so only the cookie tells this member from a visitor.
    await signInAs(ROLES.SUPER_ADMIN);
    await liveRowIs({ ...activeRow(ROLES.SUPER_ADMIN), status: "SUSPENDED" });
    await endStaffSession(mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value);
    expect(await getCurrentSession()).toBeNull();

    expect(await enterConsole()).toMatchObject({ interrupt: UNAUTHORIZED, redirectedTo: null });
  });

  it("answers a signed-in member the database does not hold with the 401 page", async () => {
    // A valid session for an id the member lookup does not find.
    await signInAs(ROLES.STAFF);

    expect(await enterConsole()).toMatchObject({ interrupt: UNAUTHORIZED, redirectedTo: null });
  });
});
