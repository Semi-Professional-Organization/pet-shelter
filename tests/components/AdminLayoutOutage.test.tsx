import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { routerMock, setMockLocation } from "../setup/nextMocks";

const actions = vi.hoisted(() => ({ getCurrentUserAction: vi.fn() }));
vi.mock("@/actions/auth", () => ({ ...actions, loginAction: vi.fn(), logoutAction: vi.fn() }));
vi.mock("@/actions/settings", () => ({
  getVolunteerFormLinks: vi.fn().mockResolvedValue({ volunteerFormResponsesUrl: "" }),
}));

import AdminLayout from "@/app/admin/layout";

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

  const show = () =>
    render(
      <AdminLayout>
        <p>section</p>
      </AdminLayout>
    );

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
