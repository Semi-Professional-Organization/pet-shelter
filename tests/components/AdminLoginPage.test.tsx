import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { routerMock } from "../setup/nextMocks";
import { setupUser } from "./support/render";

const auth = vi.hoisted(() => ({ login: vi.fn(), request: vi.fn(), enterAdminConsole: vi.fn() }));

vi.mock("@/lib/client/adminAuth", () => ({
  // Both shapes, so this file can be run against the page before and after sign-in moved
  // out of the hook: `useAdminAuth().login` then, `signInStaff` now.
  useAdminAuth: () => auth,
  signInStaff: auth.login,
  requestStaffAccess: auth.request,
  enterAdminConsole: auth.enterAdminConsole,
}));

import AdminLoginPage from "@/app/admin/login/page";
import {
  ACCESS_REQUEST_NOTE_MAX_LENGTH,
  ACCESS_REQUEST_RECEIVED_MESSAGE,
  ACCESS_REQUEST_TTL_DAYS,
} from "@/lib/domain/member";

/**
 * The staff sign-in page must not hand out the seeded accounts in production.
 *
 * On master it pre-filled `admin@hopeforstrays.org` / `admin123`, so pressing
 * "Sign In to Portal" on an untouched page signed in as SUPER_ADMIN, and it rendered
 * one-click buttons for five seeded accounts. The server refusal is the control
 * (`tests/unit/security/publishedStaffPasswords.test.ts`); this is the advertisement.
 */
describe("/admin/login", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("in production, pre-fills nothing and offers no demo sign-in", () => {
    vi.stubEnv("NODE_ENV", "production");

    const { container } = render(<AdminLoginPage />);

    expect(container.querySelector<HTMLInputElement>("#login-email")?.value).toBe("");
    expect(container.querySelector<HTMLInputElement>("#login-password")?.value).toBe("");
    expect(screen.queryByText(/Quick Demo/i)).toBeNull();
    expect(container.textContent).not.toMatch(/hopeforstrays\.org/);
  });

  it("outside production, keeps the offline demo sign-in", () => {
    render(<AdminLoginPage />);

    expect(screen.getByText(/Quick Demo/i)).toBeInTheDocument();
  });
});

/**
 * Where a successful sign-in goes, and how.
 *
 * All three ways in did `router.push("/admin/pets")`. That page only Super Admins and
 * Animal Managers can open, so a new STAFF account's first screen was a refusal (seen in
 * production on 2026-10-19). And a client-side push is bounced back to the sign-in page
 * in a browser with no cached user: the admin layout mounted here while signed out and
 * keeps that verdict across client navigation (observed locally; see
 * `tasks/decisions/2026-10-19-died-a-client-side-push-into-the-console-after-sign-in.md`).
 * `enterAdminConsole` is a document load of `/admin`, which picks the section for the
 * member's live role; `tests/unit/adminLanding.test.ts` pins that choice per role.
 */
function expectEnteredTheConsole(): void {
  expect(auth.enterAdminConsole).toHaveBeenCalledTimes(1);
  expect(routerMock.push).not.toHaveBeenCalled();
}

describe("/admin/login enters the console by a document load, never a push to one section", () => {
  beforeEach(() => {
    auth.login.mockReset();
    auth.request.mockReset();
    auth.enterAdminConsole.mockClear();
  });

  it("after signing in", async () => {
    auth.login.mockResolvedValue({ success: true });
    const user = setupUser();
    const { container } = render(<AdminLoginPage />);

    await user.type(container.querySelector("#login-email")!, "new.staff@hopeforstrays.org");
    await user.type(container.querySelector("#login-password")!, "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: /Sign In to Portal/i }));

    expectEnteredTheConsole();
  });

  it("after a demo sign-in as Staff", async () => {
    auth.login.mockResolvedValue({ success: true });
    const user = setupUser();
    render(<AdminLoginPage />);

    await user.click(screen.getByRole("button", { name: "Staff" }));

    expectEnteredTheConsole();
  });

  it("not after a refused sign-in", async () => {
    auth.login.mockResolvedValue({ success: false, error: "Invalid staff email or password." });
    const user = setupUser();
    const { container } = render(<AdminLoginPage />);

    await user.type(container.querySelector("#login-email")!, "new.staff@hopeforstrays.org");
    await user.type(container.querySelector("#login-password")!, "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: /Sign In to Portal/i }));

    expect(auth.enterAdminConsole).not.toHaveBeenCalled();
    expect(screen.getByText(/Invalid staff email or password/)).toBeInTheDocument();
  });
});

/**
 * Staff sign-up records an access request a Super Admin reviews (#322). It used to create a
 * STAFF account and enter the console on the spot for anyone holding the shared invite code,
 * and STAFF can read adoption applicants' personal data. Now asking signs nobody in: the
 * page stays put, shows the server's one reply, and asks for no password or code.
 */
describe("/admin/login Request Access", () => {
  beforeEach(() => {
    auth.request.mockReset();
    auth.enterAdminConsole.mockClear();
  });

  async function openRequestForm(user: ReturnType<typeof setupUser>): Promise<HTMLElement> {
    await user.click(screen.getByRole("button", { name: "Request Access", pressed: false }));
    return screen.getByRole("form", { name: /Request Staff Access/i });
  }

  it("asks for a name, an email and an optional note, and no password or invite code", async () => {
    const user = setupUser();
    render(<AdminLoginPage />);
    const form = await openRequestForm(user);

    expect(within(form).getByLabelText(/Full Name/i)).toBeRequired();
    expect(within(form).getByLabelText(/Email Address/i)).toBeRequired();
    const note = within(form).getByLabelText(/How are you connected to the shelter/i);
    expect(note).not.toBeRequired();
    expect(note).toHaveAttribute("maxLength", String(ACCESS_REQUEST_NOTE_MAX_LENGTH));

    expect(form.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByText(/invite code/i)).toBeNull();
    expect(screen.queryByText(/role assignment/i)).toBeNull();
    // What happens next, and what is kept, before anyone types.
    expect(screen.getByText(/Super Admin reviews every request/i)).toHaveTextContent(
      `Requests lapse after ${ACCESS_REQUEST_TTL_DAYS} days`
    );
    expect(screen.getByText(/We keep your name, email and note/i)).toBeInTheDocument();
  });

  it("counts the note's characters as they are typed", async () => {
    const user = setupUser();
    render(<AdminLoginPage />);
    const form = await openRequestForm(user);

    const note = within(form).getByLabelText(/How are you connected to the shelter/i);
    await user.type(note, "Weekend volunteer");

    expect(note).toHaveAccessibleDescription(`17/${ACCESS_REQUEST_NOTE_MAX_LENGTH} characters`);
  });

  it("sends the request, shows the reply, clears the form and stays on the page", async () => {
    auth.request.mockResolvedValue({ success: true, message: ACCESS_REQUEST_RECEIVED_MESSAGE });
    const user = setupUser();
    render(<AdminLoginPage />);
    const form = await openRequestForm(user);

    await user.type(within(form).getByLabelText(/Full Name/i), "Nurul Huda");
    await user.type(within(form).getByLabelText(/Email Address/i), "nurul@example.com");
    await user.type(
      within(form).getByLabelText(/How are you connected to the shelter/i),
      "I foster kittens for the shelter."
    );
    await user.click(within(form).getByRole("button", { name: "Send Request" }));

    expect(auth.request).toHaveBeenCalledTimes(1);
    expect(auth.request).toHaveBeenCalledWith({
      name: "Nurul Huda",
      email: "nurul@example.com",
      note: "I foster kittens for the shelter.",
    });
    expect(screen.getByRole("status")).toHaveTextContent(ACCESS_REQUEST_RECEIVED_MESSAGE);
    expect(auth.enterAdminConsole).not.toHaveBeenCalled();
    expect(routerMock.push).not.toHaveBeenCalled();
    expect(within(form).getByLabelText(/Full Name/i)).toHaveValue("");
    expect(within(form).getByLabelText(/Email Address/i)).toHaveValue("");
    expect(within(form).getByLabelText(/How are you connected to the shelter/i)).toHaveValue("");
  });

  it("shows a refusal, keeps what was typed, and holds the button through the wait", async () => {
    auth.request.mockResolvedValue({
      success: false,
      error: "Too many access requests. Please wait 30 seconds before trying again.",
      retryAfterSeconds: 30,
    });
    const user = setupUser();
    render(<AdminLoginPage />);
    const form = await openRequestForm(user);

    await user.type(within(form).getByLabelText(/Full Name/i), "Nurul Huda");
    await user.type(within(form).getByLabelText(/Email Address/i), "nurul@example.com");
    await user.click(within(form).getByRole("button", { name: "Send Request" }));

    expect(screen.getByRole("alert")).toHaveTextContent(/Too many access requests/);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(within(form).getByLabelText(/Full Name/i)).toHaveValue("Nurul Huda");
    expect(within(form).getByRole("button", { name: "Send Request" })).toBeDisabled();
    expect(auth.enterAdminConsole).not.toHaveBeenCalled();
  });

  it("names the form's submit apart from the view switcher, and says when it is sending", async () => {
    // Both were "Request Access", so a screen reader's button list held two of them.
    let answer: (value: unknown) => void = () => {};
    auth.request.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = setupUser();
    render(<AdminLoginPage />);
    const form = await openRequestForm(user);

    expect(screen.getAllByRole("button", { name: "Request Access" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Request Access" })).toHaveAttribute("aria-pressed", "true");

    await user.type(within(form).getByLabelText(/Full Name/i), "Nurul Huda");
    await user.type(within(form).getByLabelText(/Email Address/i), "nurul@example.com");
    await user.click(within(form).getByRole("button", { name: "Send Request" }));

    expect(within(form).getByRole("button", { name: "Sending request..." })).toBeDisabled();
    await act(async () => answer({ success: true, message: ACCESS_REQUEST_RECEIVED_MESSAGE }));
    expect(within(form).getByRole("button", { name: "Send Request" })).toBeEnabled();
  });
});

/**
 * The two message regions stay mounted so a message is announced when it arrives. They are
 * the first children of the card's body, and as children of a `space-y-*` stack each empty one
 * still took the stack's bottom margin: every visit showed 24px more above the form than
 * before they were added (measured in Chromium, 24px on main and 48px on the branch).
 *
 * jsdom lays nothing out, so this pins the mechanism: an empty region sits outside any
 * `space-y-*` stack and carries no margin of its own.
 */
describe("/admin/login message regions", () => {
  it.each(["login", "request"] as const)("add no space while empty, on the %s view", async (view) => {
    const user = setupUser();
    render(<AdminLoginPage />);
    if (view === "request") await user.click(screen.getByRole("button", { name: "Request Access" }));

    for (const region of [screen.getByRole("alert"), screen.getByRole("status")]) {
      expect(region).toBeEmptyDOMElement();
      expect(region.parentElement?.className).not.toMatch(/(^|\s)(sm:)?space-y-/);
      expect(region.className).not.toMatch(/(^|\s)(sm:)?m[tby]?-/);
    }
  });
});
