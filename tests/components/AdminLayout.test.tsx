import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMockLocation } from "../setup/nextMocks";
import { normalizeRole, ROLES } from "@/lib/security/permissions";
import { translations } from "@/lib/i18n/translations";
import { renderWithLanguage, setupUser } from "./support/render";
import { skipTarget } from "./support/skipLink";

const auth = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
const settings = vi.hoisted(() => ({ getVolunteerFormLinks: vi.fn() }));

vi.mock("@/lib/client/adminAuth", () => ({ useAdminAuth: () => auth.current }));
vi.mock("@/actions/settings", () => settings);

import AdminLayout from "@/app/admin/layout";

/**
 * The admin nav offers a tab exactly when its section's page opens for the member.
 *
 * The case that fails against the layout before 2026-10-19 is VOLUNTEER. The hook folded
 * the role onto the canonical set before the layout gated on it, and `normalizeRole` folds
 * VOLUNTEER onto STAFF, so a volunteer was offered "Adoption Applications", which every
 * guard behind it refuses: VOLUNTEER never held STAFF's read of applicant data.
 */
function signedInAs(role: string): void {
  auth.current = {
    user: { id: "usr-member", email: "member@hopeforstrays.org", name: "Test Member", role },
    // What the hook also returned until 2026-10-19, kept so the old layout is tested fairly.
    role: normalizeRole(role),
    isAuthenticated: true,
    isLoading: false,
    checkFailed: false,
    logout: vi.fn().mockResolvedValue(true),
  };
}

function tabs(): string[] {
  const nav = screen.getByRole("navigation", { name: "Admin Tabs" });
  return within(nav)
    .queryAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "");
}

const ALL = [
  "/admin/pets",
  "/admin/applications",
  "/admin/faqs",
  "/admin/transparency",
  "/admin/donations",
  "/admin/members",
  "/admin/audit",
  "/admin/settings",
  "/admin/bulletins",
];
const COORDINATOR_TABS = ["/admin/applications", "/admin/donations", "/admin/audit", "/admin/settings"];

describe("admin nav", () => {
  beforeEach(() => {
    setMockLocation("/admin/applications");
    settings.getVolunteerFormLinks.mockReset().mockResolvedValue({ volunteerFormResponsesUrl: "" });
  });

  it.each<[string, string[]]>([
    [ROLES.SUPER_ADMIN, ALL],
    [ROLES.ANIMAL_MANAGER, ["/admin/pets", "/admin/applications"]],
    [ROLES.CONTENT_EDITOR, ["/admin/faqs", "/admin/transparency", "/admin/bulletins"]],
    [ROLES.VOLUNTEER_COORDINATOR, COORDINATOR_TABS],
    [ROLES.STAFF, ["/admin/applications"]],
    [ROLES.ADMIN, ALL],
    [ROLES.COORDINATOR, COORDINATOR_TABS],
    [ROLES.VOLUNTEER, []],
  ])("offers %s the tabs %j", (role, expected) => {
    signedInAs(role);

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(tabs()).toEqual(expected);
  });
});

describe("volunteer form shortcut", () => {
  beforeEach(() => {
    setMockLocation("/admin/applications");
    settings.getVolunteerFormLinks.mockReset().mockResolvedValue({ volunteerFormResponsesUrl: "" });
  });

  it("asks for the form links only once the server has confirmed the role", () => {
    // Until the session sync returns, the role is the browser's cached copy, which may
    // hold one the member has since lost; the action would only be refused.
    signedInAs(ROLES.VOLUNTEER_COORDINATOR);
    auth.current = { ...auth.current, isLoading: true };

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(settings.getVolunteerFormLinks).not.toHaveBeenCalled();
  });

  it("asks for them for a confirmed coordinator", () => {
    signedInAs(ROLES.VOLUNTEER_COORDINATOR);

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(settings.getVolunteerFormLinks).toHaveBeenCalledTimes(1);
  });
});

describe("admin sidebar shell", () => {
  beforeEach(() => {
    setMockLocation("/admin/pets");
    settings.getVolunteerFormLinks.mockReset().mockResolvedValue({ volunteerFormResponsesUrl: "" });
  });

  it("renders a collapsible sidebar trigger beside the admin navigation", () => {
    signedInAs(ROLES.SUPER_ADMIN);

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(screen.getAllByRole("button", { name: "Toggle Sidebar" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("navigation", { name: "Admin Tabs" })).toBeInTheDocument();
  });

  it("renders a main landmark on /admin/login", () => {
    setMockLocation("/admin/login");
    auth.current = {
      user: null,
      role: null,
      isAuthenticated: false,
      isLoading: false,
      checkFailed: false,
      logout: vi.fn().mockResolvedValue(true),
    };

    render(
      <AdminLayout>
        <p>login form</p>
      </AdminLayout>
    );

    const main = screen.getByRole("main");
    expect(within(main).getByText("login form")).toBeInTheDocument();
  });

  it("renders a main landmark while verifying the staff session", () => {
    setMockLocation("/admin/pets");
    signedInAs(ROLES.SUPER_ADMIN);
    auth.current = { ...auth.current, isLoading: true };

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(screen.getByRole("main")).toHaveTextContent("Verifying Staff Session...");
  });

  it("renders a main landmark and alert when the session check fails with no cached user", () => {
    setMockLocation("/admin/pets");
    auth.current = {
      user: null,
      role: null,
      isAuthenticated: false,
      isLoading: false,
      checkFailed: true,
      logout: vi.fn().mockResolvedValue(true),
    };

    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    const main = screen.getByRole("main");
    expect(within(main).getByRole("alert")).toHaveTextContent("Your sign-in could not be checked");
  });

  it("closes the mobile sidebar sheet when a section link is clicked", async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
    try {
      signedInAs(ROLES.SUPER_ADMIN);
      const user = userEvent.setup();

      render(
        <AdminLayout>
          <p>section</p>
        </AdminLayout>
      );

      await user.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
      const nav = await screen.findByRole("navigation", { name: "Admin Tabs" });
      await user.click(within(nav).getByRole("link", { name: /Applications/i }));

      expect(screen.queryByRole("navigation", { name: "Admin Tabs" })).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true });
    }
  });

  it("exposes a visible Close button on the mobile sidebar drawer", async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { value: 320, configurable: true });
    try {
      signedInAs(ROLES.SUPER_ADMIN);
      const user = userEvent.setup();

      render(
        <AdminLayout>
          <p>section</p>
        </AdminLayout>
      );

      await user.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
      const sheet = await screen.findByRole("dialog");
      expect(sheet.className).not.toContain("[&>button]:hidden");
      const closeBtn = within(sheet).getByRole("button", { name: "Close" });
      await user.click(closeBtn);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true });
    }
  });

  it("removes horizontal padding in the collapsed desktop icon rail", () => {
    signedInAs(ROLES.SUPER_ADMIN);

    const { container } = render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    const header = container.querySelector('[data-slot="sidebar-header"]');
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    const group = container.querySelector('[data-slot="sidebar-group"]');
    const menus = container.querySelectorAll('[data-slot="sidebar-menu"]');

    expect(header?.className).toContain("group-data-[collapsible=icon]:px-0");
    expect(header?.className).toContain("group-data-[collapsible=icon]:items-center");
    expect(footer?.className).toContain("group-data-[collapsible=icon]:px-0");
    expect(group?.className).toContain("group-data-[collapsible=icon]:px-0");
    menus.forEach((menu) => {
      expect(menu.className).toContain("group-data-[collapsible=icon]:items-center");
    });
  });
});

describe("admin skip link", () => {
  const SKIP = translations.en.nav.skipToContent;

  beforeEach(() => {
    setMockLocation("/admin/pets");
    settings.getVolunteerFormLinks.mockReset().mockResolvedValue({ volunteerFormResponsesUrl: "" });
  });

  it.each(["en", "ms"] as const)("comes first and passes the sidebar and the header (%s)", async (language) => {
    signedInAs(ROLES.SUPER_ADMIN);
    renderWithLanguage(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>,
      { language }
    );

    await setupUser().tab();

    const link = screen.getByRole("link", { name: translations[language].nav.skipToContent });
    expect(link).toHaveFocus();
    const target = skipTarget(link);
    expect(target).toHaveTextContent(/^section$/);
    expect(target).not.toHaveAttribute("tabindex");
    expect(screen.getByRole("main")).toContainElement(target);
  });

  it.each(["/admin/login", "/admin/invite"])("is not drawn on %s, which has nothing to skip", (path) => {
    setMockLocation(path);
    auth.current = { user: null, isAuthenticated: false, isLoading: false, checkFailed: false, logout: vi.fn() };
    render(
      <AdminLayout>
        <p>form</p>
      </AdminLayout>
    );

    expect(screen.getByText("form")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: SKIP })).not.toBeInTheDocument();
  });

  it.each([
    ["the session is being checked", { isLoading: true }],
    ["the check has failed", { isAuthenticated: false, checkFailed: true }],
  ])("is not drawn while %s, when the content is not there either", (_, state) => {
    signedInAs(ROLES.SUPER_ADMIN);
    auth.current = { ...auth.current, ...state };
    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: SKIP })).not.toBeInTheDocument();
  });
});
