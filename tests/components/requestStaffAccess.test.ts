import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routerMock } from "../setup/nextMocks";

const actions = vi.hoisted(() => ({
  requestAccessAction: vi.fn(),
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
  getCurrentUserAction: vi.fn(),
}));

vi.mock("@/actions/auth", () => actions);

import { enterAdminConsole, requestStaffAccess } from "@/lib/client/adminAuth";
import { ACCESS_REQUEST_RECEIVED_MESSAGE } from "@/lib/domain/member";

/**
 * `requestStaffAccess`, the public form's client wrapper (#322), run for real: the sign-in page's
 * own tests replace this whole module, so none of its mapping ran in any test.
 *
 * Asking for access signs nobody in. A cached user would hand the console a fallback session
 * the server never sealed, and a navigation would leave the page that shows the reply.
 */
const REQUEST = { name: "Nurul Huda", email: "nurul@example.com", note: "Weekend volunteer" };

describe("requestStaffAccess", () => {
  let setItem: ReturnType<typeof vi.spyOn>;
  let stderr: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    for (const action of Object.values(actions)) action.mockReset();
    localStorage.clear();
    // Spy where setItem lives. jsdom's Storage (Node 24, CI) inherits it, and defining an own
    // `setItem` there stores an ITEM named "setItem" instead of installing the spy, so writes
    // bypass it. The setup's shim (Node 26) owns it. The probe below proves the spy sees writes.
    const owner = Object.hasOwn(localStorage, "setItem") ? localStorage : Object.getPrototypeOf(localStorage);
    setItem = vi.spyOn(owner, "setItem");
    // jsdom implements no navigation, and this version reports an attempt straight to stderr.
    stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  function navigations(): string[] {
    return stderr.mock.calls
      .map((call: unknown[]) => String(call[0]))
      .filter((line: string) => /navigation/i.test(line));
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Nothing cached, no navigation, no client-side route change. */
  function expectSignedNobodyIn(): void {
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(navigations()).toEqual([]);
    expect(routerMock.push).not.toHaveBeenCalled();
  }

  it("sees a write to storage, and the spy itself stores nothing", () => {
    // The probe the storage checks rely on: without it, a spy that never installed would let
    // "nothing was cached" pass whatever the wrapper wrote.
    expect(localStorage.length).toBe(0);
    localStorage.setItem("probe", "1");
    expect(setItem).toHaveBeenCalledWith("probe", "1");
    expect(localStorage.length).toBe(1);
  });

  it("watches for navigation the way jsdom reports it", () => {
    // The probe the other cases rely on: a real `enterAdminConsole` is seen. If jsdom moves
    // the report elsewhere, this fails rather than the others passing blind.
    enterAdminConsole();
    expect(navigations()).toHaveLength(1);
  });

  it("returns the server's reply on success and signs nobody in", async () => {
    actions.requestAccessAction.mockResolvedValue({ success: true, message: "Server reply" });

    await expect(requestStaffAccess(REQUEST)).resolves.toEqual({ success: true, message: "Server reply" });

    expect(actions.requestAccessAction).toHaveBeenCalledWith(REQUEST);
    expectSignedNobodyIn();
  });

  it("falls back to the one shared reply when the server sends none", async () => {
    actions.requestAccessAction.mockResolvedValue({ success: true });

    await expect(requestStaffAccess(REQUEST)).resolves.toEqual({
      success: true,
      message: ACCESS_REQUEST_RECEIVED_MESSAGE,
    });
    expectSignedNobodyIn();
  });

  it("keeps the wait on a refusal, which holds the form's button", async () => {
    actions.requestAccessAction.mockResolvedValue({
      success: false,
      error: "Too many access requests. Please wait 30 seconds before trying again.",
      retryAfterSeconds: 30,
    });

    await expect(requestStaffAccess(REQUEST)).resolves.toEqual({
      success: false,
      error: "Too many access requests. Please wait 30 seconds before trying again.",
      retryAfterSeconds: 30,
    });
    expectSignedNobodyIn();
  });

  it("turns a call that throws into a refusal", async () => {
    actions.requestAccessAction.mockRejectedValue(new Error("Failed to fetch"));

    await expect(requestStaffAccess(REQUEST)).resolves.toEqual({ success: false, error: "Failed to fetch" });
    expectSignedNobodyIn();
  });
});
