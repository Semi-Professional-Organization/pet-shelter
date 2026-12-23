import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { routerMock, setMockLocation } from "../setup/nextMocks";

const actions = vi.hoisted(() => ({ getCurrentUserAction: vi.fn(), logoutAction: vi.fn() }));
vi.mock("@/actions/auth", () => ({ ...actions, loginAction: vi.fn() }));
vi.mock("@/actions/settings", () => ({
  getVolunteerFormLinks: vi.fn().mockResolvedValue({ volunteerFormResponsesUrl: "" }),
}));

import AdminLayout from "@/app/admin/layout";
import { cacheUser } from "@/lib/client/adminAuth";
import { setupUser } from "./support/render";

function show() {
  render(
    <AdminLayout>
      <p>section</p>
    </AdminLayout>
  );
}

/**
 * A browser with no cached copy of its member (storage blocked or cleared), when the server cannot say
 * who is signed in. It was sent to the sign-in form, which reads as "you were signed out" and which
 * cannot work in the same outage.
 */
describe("the console when the session check fails and the browser knows nobody", () => {
  beforeEach(() => {
    localStorage.clear();
    setMockLocation("/admin/pets");
    actions.getCurrentUserAction.mockReset();
  });

  it("says the sign-in could not be checked, and stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    actions.getCurrentUserAction.mockRejectedValue(new Error("masked"));

    show();

    expect(await screen.findByRole("alert")).toHaveTextContent("You have not been signed out");
    expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
    expect(screen.queryByText("section")).not.toBeInTheDocument();
    // The redirect is an effect, and it runs after the alert is on screen.
    await act(async () => {});
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("still sends somebody the server does not know to the sign-in form", async () => {
    actions.getCurrentUserAction.mockResolvedValue({ user: null });

    show();

    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/admin/login"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/**
 * Signing out asks the database, so in an outage it can take as long as the connection timeout. The
 * browser drops its cookie only when the answer arrives: a sign-in form shown before that tells somebody
 * on a shared computer they may walk away, and leaves the next person signed in as them.
 */
describe("signing out during an outage", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setMockLocation("/admin/pets");
    cacheUser({ id: "usr-1", email: "member@shelter.example", name: "Member", role: "ADMIN" });
    actions.getCurrentUserAction.mockReset().mockRejectedValue(new Error("masked"));
  });

  it("keeps the console until the server has answered, then goes to the sign-in form", async () => {
    let answer!: (value: { success: boolean }) => void;
    actions.logoutAction.mockReset().mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();

    await setupUser().click(await screen.findByRole("button", { name: "Sign Out" }));

    expect(screen.getByRole("button", { name: "Signing Out..." })).toBeDisabled();
    expect(routerMock.push).not.toHaveBeenCalled();

    await act(async () => answer({ success: true }));

    expect(routerMock.push).toHaveBeenCalledWith("/admin/login");
    // It would say "You have not been signed out".
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the console and says so when no answer comes", async () => {
    // The network dropped, or a deploy retired the page's action. The cookie is still in the browser.
    actions.logoutAction.mockReset().mockRejectedValue(new Error("Failed to fetch"));
    show();

    await setupUser().click(await screen.findByRole("button", { name: "Sign Out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("you may still be signed in");
    // A page older than the last deploy fails the same way however often it is asked.
    expect(screen.getByRole("alert")).toHaveTextContent("Reload this page");
    expect(screen.getByText("section")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeEnabled();
    await act(async () => {});
    expect(routerMock.push).not.toHaveBeenCalled();
  });
});
