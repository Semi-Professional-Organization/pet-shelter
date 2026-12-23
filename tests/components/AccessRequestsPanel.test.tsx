import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { ACCESS_REQUEST_TTL_DAYS, type MemberRecord } from "@/lib/domain/member";
import { setupUser } from "./support/render";

const actions = vi.hoisted(() => ({
  approveAccessRequest: vi.fn(),
  inviteMember: vi.fn(),
  rejectAccessRequest: vi.fn(),
  resendInvitation: vi.fn(),
  toggleMemberStatus: vi.fn(),
  updateMemberRole: vi.fn(),
}));

vi.mock("@/actions/members", () => actions);

import { MemberDataTable } from "@/components/admin/MemberDataTable";

/**
 * The Access requests panel on Staff & Permissions (#322), driven through the table that
 * mounts it, so each case covers the controller's wiring to the server actions too.
 *
 * Liveness is judged against the `now` the server page passes in, never the browser's own
 * clock, so every date here is an offset from one fixed instant. A table that read
 * `Date.now()` instead would see every fixture request as lapsed years ago.
 */
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2020-06-15T04:00:00.000Z");

function iso(offsetMs: number): string {
  return new Date(NOW + offsetMs).toISOString();
}

function row(id: string, name: string, overrides: Partial<MemberRecord> = {}): MemberRecord {
  return {
    id,
    email: `${id}@example.com`,
    name,
    role: "STAFF",
    status: "ACTIVE",
    lastLoginAt: null,
    invitedBy: null,
    hasPendingInvite: false,
    inviteExpiresAt: null,
    accessRequestExpiresAt: null,
    accessRequestNote: null,
    createdAt: iso(-30 * DAY),
    updatedAt: iso(-30 * DAY),
    ...overrides,
  };
}

/**
 * A request still waiting: PENDING and not yet lapsed. `askedDaysAgo` sets when the person
 * last asked, which is what its expiry is counted from; `createdAt` is the row's first ask.
 */
function liveRequest(
  id: string,
  name: string,
  { askedDaysAgo = 4, ...overrides }: Partial<MemberRecord> & { askedDaysAgo?: number } = {}
): MemberRecord {
  return row(id, name, {
    status: "PENDING",
    accessRequestExpiresAt: iso((ACCESS_REQUEST_TTL_DAYS - askedDaysAgo) * DAY),
    createdAt: iso(-askedDaysAgo * DAY),
    ...overrides,
  });
}

/** The same row once the server has handled it, as the revalidated roster brings it back. */
function handled(request: MemberRecord, status: "INVITED" | "REJECTED"): MemberRecord {
  return { ...request, status, accessRequestExpiresAt: null };
}

const OPERATOR = row("me", "Operator", { role: "SUPER_ADMIN" });

function panel(): HTMLElement {
  return screen.getByRole("region", { name: /Access requests/ });
}

function table(members: MemberRecord[]) {
  return <MemberDataTable members={members} currentUserId="me" now={NOW} />;
}

function renderTable(members: MemberRecord[]) {
  return render(table(members));
}

const UNREACHABLE = "Could not reach the server. Refresh the page to see whether this request was handled.";

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});

describe("Access requests panel", () => {
  it("lists only live requests, oldest first, with their dates", () => {
    renderTable([
      OPERATOR,
      liveRequest("newer", "Newer Requester", { askedDaysAgo: 1 }),
      liveRequest("older", "Older Requester", { askedDaysAgo: 5 }),
      row("lapsed", "Lapsed Requester", {
        status: "PENDING",
        accessRequestExpiresAt: iso(-1 * DAY),
        createdAt: iso(-8 * DAY),
      }),
      row("declined", "Declined Requester", { status: "REJECTED" }),
      row("invited", "Invited Member", { status: "INVITED" }),
    ]);

    const region = panel();
    expect(region).toHaveAccessibleName("Access requests (2)");
    const names = within(region)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(names).toEqual(["Older Requester", "Newer Requester"]);

    const older = within(region).getAllByRole("listitem")[0];
    expect(older.querySelectorAll("time")).toHaveLength(2);
    expect(older).toHaveTextContent(/Requested .+ · Lapses .+/);
  });

  it("dates and orders a renewed request by its latest ask, not the row's first one", () => {
    // Asked on 16 Apr, lapsed, asked again yesterday: the renewal moves the expiry and keeps
    // createdAt. The panel showed "Requested 16 Apr 2020" and listed it first.
    renderTable([
      OPERATOR,
      liveRequest("renewed", "Renewed Requester", { askedDaysAgo: 1, createdAt: iso(-60 * DAY) }),
      liveRequest("waiting", "Waiting Requester", { askedDaysAgo: 3 }),
    ]);

    const region = panel();
    const names = within(region)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(names).toEqual(["Waiting Requester", "Renewed Requester"]);

    const renewed = within(region).getAllByRole("listitem")[1];
    expect(renewed).toHaveTextContent("Requested 14 Jun 2020 · Lapses 21 Jun 2020");
    expect(renewed.querySelector("time")).toHaveAttribute("dateTime", iso(-1 * DAY));
  });

  it("dates a request in shelter time whatever zone the machine rendering it is in", () => {
    // Vercel renders in UTC; the shelter, its admins and its invitation emails are in
    // Asia/Kuala_Lumpur. 18:00 UTC on 20 Jun is already 21 Jun there.
    const zone = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      expect(new Date("2020-06-20T18:00:00.000Z").getDate()).toBe(20); // the switch took
      renderTable([
        OPERATOR,
        row("late", "Late Evening Requester", {
          status: "PENDING",
          accessRequestExpiresAt: "2020-06-20T18:00:00.000Z",
        }),
      ]);

      expect(within(panel()).getByRole("listitem")).toHaveTextContent(
        "Requested 14 Jun 2020 · Lapses 21 Jun 2020"
      );
    } finally {
      process.env.TZ = zone;
    }
  });

  it("caps a tall note's height instead of letting it stretch the panel", () => {
    // 300 characters, the most a note may hold, almost all of them line breaks.
    const note = `a${"\n".repeat(298)}b`;
    expect(note).toHaveLength(300);
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda", { accessRequestNote: note })]);

    const shown = within(panel()).getByText((_, element) => element?.textContent === note);
    // jsdom lays nothing out, so this pins the classes that bound the height; the whole
    // note stays in the DOM, readable by scrolling.
    expect(shown).toHaveClass("max-h-32", "overflow-y-auto");
  });

  it("is absent when no request is live", () => {
    renderTable([
      OPERATOR,
      row("lapsed", "Lapsed Requester", { status: "PENDING", accessRequestExpiresAt: iso(-1 * DAY) }),
      row("declined", "Declined Requester", { status: "REJECTED" }),
    ]);

    expect(screen.queryByRole("region", { name: /Access requests/ })).toBeNull();
  });

  it("renders the requester's note as text, never as markup", () => {
    const note = '<img src="x" onerror="alert(1)"><b>Volunteer</b> & friend';
    const { container } = renderTable([OPERATOR, liveRequest("r1", "Nurul Huda", { accessRequestNote: note })]);

    expect(within(panel()).getByText(note)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });

  it("approves with Staff unless the approver picks another role, naming the request it saw", async () => {
    actions.approveAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    const first = liveRequest("r1", "Nurul Huda", { askedDaysAgo: 5 });
    const second = liveRequest("r2", "Ahmad Faiz", { askedDaysAgo: 2 });
    renderTable([OPERATOR, first, second]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /^Staff/ })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: /Approve & Send Invitation/ }));

    // The expiry is the version of the request this page showed: a renewal since moves it,
    // and the server then refuses rather than approve a request nobody here has read.
    expect(actions.approveAccessRequest).toHaveBeenLastCalledWith("r1", "STAFF", first.accessRequestExpiresAt);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/Nurul Huda is approved as Staff/);

    await user.click(within(panel()).getByRole("button", { name: "Approve Ahmad Faiz's request" }));
    dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: /^Animal Manager/ }));
    await user.click(within(dialog).getByRole("button", { name: /Approve & Send Invitation/ }));

    expect(actions.approveAccessRequest).toHaveBeenLastCalledWith(
      "r2",
      "ANIMAL_MANAGER",
      second.accessRequestExpiresAt
    );
    expect(actions.approveAccessRequest).toHaveBeenCalledTimes(2);
  });

  it("preselects Staff on every request, whatever the last dialog picked", async () => {
    actions.approveAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    const second = liveRequest("r2", "Ahmad Faiz", { askedDaysAgo: 2 });
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda", { askedDaysAgo: 5 }), second]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    let dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: /^Super Admin/ }));
    expect(within(dialog).getByText(/Grant this only when it is genuinely required/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(actions.approveAccessRequest).not.toHaveBeenCalled();

    await user.click(within(panel()).getByRole("button", { name: "Approve Ahmad Faiz's request" }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /^Staff/ })).toBeChecked();
    expect(within(dialog).queryByText(/Grant this only when it is genuinely required/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: /Approve & Send Invitation/ }));

    expect(actions.approveAccessRequest).toHaveBeenCalledTimes(1);
    expect(actions.approveAccessRequest).toHaveBeenCalledWith("r2", "STAFF", second.accessRequestExpiresAt);
  });

  it("warns before granting Super Admin, as the Invite dialog does", async () => {
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText(/Grant this only when it is genuinely required/)).toBeNull();

    await user.click(within(dialog).getByRole("radio", { name: /^Super Admin/ }));
    expect(within(dialog).getByText(/Grant this only when it is genuinely required/)).toBeInTheDocument();
  });

  it("keeps the email failure on screen when an approval only half succeeds", async () => {
    // It asks the approver to act (Resend), so it must not vanish with the 5-second notice.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const warning =
        'Request approved, but the invitation email failed to send (bounced). Use "Resend" on their row.';
      actions.approveAccessRequest.mockResolvedValue({ success: true, error: warning, status: 200 });
      const user = setupUser();
      renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

      await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Approve & Send Invitation/ }));

      expect(screen.getByRole("alert")).toHaveTextContent(warning);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.getByRole("alert")).toHaveTextContent(warning);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the email failure on screen when an invitation only half succeeds", async () => {
    // The same instruction to Resend, from the Invite dialog: it must outlive the notice too.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const warning =
        'Invitation created, but the email failed to send (bounced). Use "Resend" on their row.';
      actions.inviteMember.mockResolvedValue({ success: true, error: warning, status: 201 });
      const user = setupUser();
      renderTable([OPERATOR]);

      await user.click(screen.getByRole("button", { name: /Invite Staff Member/ }));
      const dialog = screen.getByRole("dialog");
      await user.type(within(dialog).getByLabelText(/Full Name/), "New Person");
      await user.type(within(dialog).getByLabelText(/Email Address/), "new@example.com");
      await user.click(within(dialog).getByRole("button", { name: /Send Invitation/ }));

      expect(screen.getByRole("alert")).toHaveTextContent(warning);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.getByRole("alert")).toHaveTextContent(warning);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a refused approval once its dialog has closed, above the requests", async () => {
    actions.approveAccessRequest.mockResolvedValue({
      success: false,
      error: "This request was already handled, or it has changed. Refresh the list.",
      status: 409,
    });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Approve & Send Invitation/ }));

    // The banner sits behind the modal: a dialog that stayed open would hide the refusal.
    expect(screen.queryByRole("dialog")).toBeNull();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/already handled, or it has changed/);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    // Below the panel it was off-screen once a few requests were waiting (measured at
    // y=1418 with eight). Both regions sit above the panel, next to what produced them.
    for (const region of [alert, screen.getByRole("status")]) {
      expect(region.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it.each([
    ["approve", "Approve Nurul Huda's request", /Approve & Send Invitation/, actions.approveAccessRequest],
    ["reject", "Reject Nurul Huda's request", "Reject Request", actions.rejectAccessRequest],
  ] as const)("says so when the %s call never gets an answer", async (_, opener, submit, action) => {
    // A network drop, a timeout or a deploy in between rejects the action's promise. The
    // dialog closed and nothing was said, so the approver could not tell whether it landed.
    action.mockRejectedValue(new Error("Failed to fetch"));
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: opener }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: submit }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE);
    expect(within(panel()).getByRole("button", { name: opener })).toBeEnabled();
  });

  it("asks before rejecting, says when the request is deleted, and sends nothing on cancel", async () => {
    actions.rejectAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    let dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/deleted after 31 days/);
    expect(dialog).not.toHaveTextContent(/kept on record/);
    expect(actions.rejectAccessRequest).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(actions.rejectAccessRequest).not.toHaveBeenCalled();

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Reject Request" }));

    expect(actions.rejectAccessRequest).toHaveBeenCalledTimes(1);
    expect(actions.rejectAccessRequest).toHaveBeenCalledWith("r1", iso(3 * DAY));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nurul Huda's request has been rejected. It will be deleted after 31 days."
    );
  });
});

/**
 * The member actions that predate requests share the approve and reject handlers' shape, and
 * had the same gap: a rejected action promise was unhandled and said nothing.
 */
describe("A member action that never gets an answer", () => {
  const GENERIC = "Could not reach the server. Refresh the page to see whether the change was made.";
  const MEMBERS = [OPERATOR, row("colleague", "Colleague"), row("invited", "Invited Member", { status: "INVITED" })];

  function buttonInRowOf(name: string, button: RegExp): HTMLElement {
    const tr = within(screen.getByRole("table")).getByText(name).closest("tr");
    if (!tr) throw new Error(`no row for ${name}`);
    return within(tr).getByRole("button", { name: button });
  }

  const cases: Array<[string, keyof typeof actions, (user: ReturnType<typeof setupUser>) => Promise<void>]> = [
    [
      "an invite",
      "inviteMember",
      async (user) => {
        await user.click(screen.getByRole("button", { name: /Invite Staff Member/ }));
        const dialog = screen.getByRole("dialog");
        await user.type(within(dialog).getByLabelText(/Full Name/), "New Person");
        await user.type(within(dialog).getByLabelText(/Email Address/), "new@example.com");
        await user.click(within(dialog).getByRole("button", { name: /Send Invitation/ }));
      },
    ],
    [
      "a role change",
      "updateMemberRole",
      async (user) => {
        await user.click(buttonInRowOf("Colleague", /Edit Role/));
        const dialog = screen.getByRole("dialog");
        await user.click(within(dialog).getByRole("radio", { name: /^Animal Manager/ }));
        await user.click(within(dialog).getByRole("button", { name: /Save Role/ }));
      },
    ],
    [
      "a suspension",
      "toggleMemberStatus",
      async (user) => {
        await user.click(buttonInRowOf("Colleague", /Suspend/));
        await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Suspend Access/ }));
      },
    ],
    ["a resend", "resendInvitation", async (user) => user.click(buttonInRowOf("Invited Member", /Resend/))],
  ];

  it.each(cases)("says so for %s", async (_, action, perform) => {
    actions[action].mockRejectedValue(new Error("Failed to fetch"));
    const user = setupUser();
    renderTable(MEMBERS);

    await perform(user);

    expect(actions[action]).toHaveBeenCalledTimes(1);
    // A dialog left open makes the page behind it inert, so the region is looked up hidden too.
    await waitFor(() => expect(screen.getByRole("alert", { hidden: true })).toHaveTextContent(GENERIC));
  });
});

/**
 * Where keyboard focus lands once a decision closes its dialog. The dialog hands focus back
 * to the button that opened it, and the revalidated roster then removes that button's row,
 * or the whole panel with the last request, which dropped focus to <body>. The roster can
 * arrive before or after the dialog closes; both orders are covered.
 */
describe("Focus after a decision", () => {
  const FIRST = liveRequest("r1", "Nurul Huda", { askedDaysAgo: 5 });
  const SECOND = liveRequest("r2", "Ahmad Faiz", { askedDaysAgo: 2 });

  it("moves to the next request's Approve button when the roster arrives after the dialog closes", async () => {
    actions.approveAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    const { rerender } = renderTable([OPERATOR, FIRST, SECOND]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Approve & Send Invitation/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    rerender(table([OPERATOR, handled(FIRST, "INVITED"), SECOND]));

    await waitFor(() =>
      expect(within(panel()).getByRole("button", { name: "Approve Ahmad Faiz's request" })).toHaveFocus()
    );
  });

  it("moves to the panel heading when the roster arrives while the dialog is still open", async () => {
    let answer: (value: unknown) => void = () => {};
    actions.rejectAccessRequest.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = setupUser();
    const { rerender } = renderTable([OPERATOR, FIRST, SECOND]);

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject Request" }));
    rerender(table([OPERATOR, handled(FIRST, "REJECTED"), SECOND]));
    await act(async () => answer({ success: true, status: 200 }));

    await waitFor(() => expect(screen.getByRole("heading", { name: /Access requests/ })).toHaveFocus());
  });

  it("moves to Invite Staff Member when the last request is handled and the panel goes", async () => {
    actions.rejectAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    const { rerender } = renderTable([OPERATOR, FIRST]);

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject Request" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    rerender(table([OPERATOR, handled(FIRST, "REJECTED")]));

    expect(screen.queryByRole("region", { name: /Access requests/ })).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: /Invite Staff Member/ })).toHaveFocus());
  });

  it("returns to the button that opened the dialog when the approver cancels", async () => {
    const user = setupUser();
    renderTable([OPERATOR, FIRST, SECOND]);

    const opener = within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" });
    await user.click(opener);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe("Staff table with access requests", () => {
  function rowOf(name: string): HTMLElement {
    const tr = within(screen.getByRole("table")).getByText(name).closest("tr");
    if (!tr) throw new Error(`no row for ${name}`);
    return tr;
  }

  const MEMBERS = [
    OPERATOR,
    row("colleague", "Colleague"),
    liveRequest("waiting", "Waiting Requester"),
    row("lapsed", "Lapsed Requester", { status: "PENDING", accessRequestExpiresAt: iso(-1 * DAY) }),
    row("declined", "Declined Requester", { status: "REJECTED" }),
  ];

  it("leaves requests out of the default view, and counts them in the filter", () => {
    renderTable(MEMBERS);
    const table = screen.getByRole("table");

    expect(within(table).getByText("Colleague")).toBeInTheDocument();
    expect(within(table).queryByText("Waiting Requester")).toBeNull();
    expect(within(table).queryByText("Lapsed Requester")).toBeNull();
    expect(within(table).queryByText("Declined Requester")).toBeNull();

    const filter = screen.getByLabelText("Status:");
    expect(within(filter).getByRole("option", { name: "All Members (2)" })).toBeInTheDocument();
    expect(within(filter).getByRole("option", { name: "Access request (2)" })).toBeInTheDocument();
    expect(within(filter).getByRole("option", { name: "Rejected (1)" })).toBeInTheDocument();
  });

  it("offers no member controls on a request, and marks a lapsed one", async () => {
    const user = setupUser();
    renderTable(MEMBERS);

    await user.selectOptions(screen.getByLabelText("Status:"), "PENDING");

    const lapsed = rowOf("Lapsed Requester");
    expect(lapsed).toHaveTextContent("Request lapsed");
    expect(within(lapsed).queryByRole("button", { name: /Approve/ })).toBeNull();
    expect(within(lapsed).getByRole("button", { name: "Reject Lapsed Requester's request" })).toBeEnabled();

    const waiting = rowOf("Waiting Requester");
    expect(waiting).not.toHaveTextContent("Request lapsed");
    expect(within(waiting).getByRole("button", { name: "Approve Waiting Requester's request" })).toBeEnabled();

    for (const tr of [lapsed, waiting]) {
      for (const control of [/Edit Role/, /Suspend/, /Reactivate/, /Resend/]) {
        expect(within(tr).queryByRole("button", { name: control })).toBeNull();
      }
    }

    await user.selectOptions(screen.getByLabelText("Status:"), "REJECTED");
    expect(within(rowOf("Declined Requester")).queryAllByRole("button")).toEqual([]);
  });

  it("rejects a lapsed request from its row", async () => {
    actions.rejectAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    renderTable(MEMBERS);

    await user.selectOptions(screen.getByLabelText("Status:"), "PENDING");
    await user.click(
      within(rowOf("Lapsed Requester")).getByRole("button", { name: "Reject Lapsed Requester's request" })
    );
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject Request" }));

    expect(actions.rejectAccessRequest).toHaveBeenCalledWith("lapsed", iso(-1 * DAY));
  });

  it("searches a request by what its row shows, and words the counts as requests", async () => {
    // A request row's role column holds the STAFF default but shows "No access", so a search
    // for "staff" matched every request.
    const user = setupUser();
    renderTable(MEMBERS);
    const search = screen.getByPlaceholderText(/Filter by name, email or role/);

    await user.type(search, "staff");
    expect(within(screen.getByRole("table")).getByText("Colleague")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status:"), "PENDING");
    expect(screen.getByText("No requests match the selected filters.")).toBeInTheDocument();
    expect(screen.getByText(/^Showing/)).toHaveTextContent("Showing 0 of 0 requests");

    await user.clear(search);
    await user.type(search, "waiting");
    expect(rowOf("Waiting Requester")).toBeInTheDocument();
    expect(screen.getByText(/^Showing/)).toHaveTextContent("Showing 1 of 1 requests");

    await user.selectOptions(screen.getByLabelText("Status:"), "all");
    await user.clear(search);
    expect(screen.getByText(/^Showing/)).toHaveTextContent("Showing 2 of 2 staff accounts");
  });
});
