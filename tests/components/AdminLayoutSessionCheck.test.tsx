import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { routerMock, setMockLocation } from "../setup/nextMocks";

const actions = vi.hoisted(() => ({ getCurrentUserAction: vi.fn() }));

vi.mock("@/actions/auth", () => ({
  getCurrentUserAction: actions.getCurrentUserAction,
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
}));
vi.mock("@/actions/settings", () => ({
  getVolunteerFormLinks: vi.fn().mockResolvedValue({ volunteerFormResponsesUrl: "" }),
}));

import AdminLayout from "@/app/admin/layout";

/**
 * When the admin layout asks the server who is signed in.
 *
 * The check is a member-row read through the DAL. The layout also wraps /admin/login and
 * /admin/invite, renders them as they are, and used to run the check there too, for an
 * answer nothing read; on a signed-out visit it also wiped the cached copy a sign-in was
 * about to rely on. The first case fails against that layout.
 */
describe("admin layout session check", () => {
  beforeEach(() => {
    actions.getCurrentUserAction.mockReset().mockResolvedValue({ user: null });
  });

  it.each(["/admin/login", "/admin/invite"])("is not made on %s", (path) => {
    setMockLocation(path);

    render(
      <AdminLayout>
        <p>page</p>
      </AdminLayout>
    );

    expect(actions.getCurrentUserAction).not.toHaveBeenCalled();
  });

  it("is made on a section", () => {
    setMockLocation("/admin/applications");

    render(
      <AdminLayout>
        <p>page</p>
      </AdminLayout>
    );

    expect(actions.getCurrentUserAction).toHaveBeenCalledTimes(1);
  });
});

/**
 * What the layout does with the answer. The server says `{ user: null }` for nobody and
 * throws when it cannot check, as in a database outage. Only the first signs a member out:
 * the form it leads to could not sign them back in during the second. A browser that holds no copy of
 * its member is `AdminLayoutOutage.test.tsx`.
 */
describe("admin layout after the session check", () => {
  beforeEach(() => {
    localStorage.setItem(
      "hope_for_strays_admin_session",
      JSON.stringify({ id: "usr-staff-01", email: "staff@hopeforstrays.org", name: "Cached Staff", role: "STAFF" })
    );
    setMockLocation("/admin/applications");
    actions.getCurrentUserAction.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  function renderLayout(): void {
    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );
  }

  it("keeps the member and the console on screen when they cannot be checked", async () => {
    actions.getCurrentUserAction.mockRejectedValue(new Error("Your sign-in cannot be checked right now."));
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderLayout();

    expect(await screen.findByText("section")).toBeInTheDocument();
    expect(screen.getByText("Cached Staff")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Admin Tabs" })).toBeInTheDocument();
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("sends them to sign in, and shows nothing, when the server says nobody is signed in", async () => {
    actions.getCurrentUserAction.mockResolvedValue({ user: null });

    renderLayout();

    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/admin/login"));
    expect(screen.queryByText("section")).not.toBeInTheDocument();
    expect(screen.queryByText("Cached Staff")).not.toBeInTheDocument();
  });
});
