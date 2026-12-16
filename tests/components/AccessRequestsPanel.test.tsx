import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { MemberRecord } from "@/lib/domain/member";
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

/** A request still waiting: PENDING and not yet lapsed. */
function liveRequest(id: string, name: string, overrides: Partial<MemberRecord> = {}): MemberRecord {
  return row(id, name, {
    status: "PENDING",
    accessRequestExpiresAt: iso(3 * DAY),
    createdAt: iso(-4 * DAY),
    ...overrides,
  });
}

const OPERATOR = row("me", "Operator", { role: "SUPER_ADMIN" });

function panel(): HTMLElement {
  return screen.getByRole("region", { name: /Access requests/ });
}

function renderTable(members: MemberRecord[]) {
  return render(<MemberDataTable members={members} currentUserId="me" now={NOW} />);
}

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});

describe("Access requests panel", () => {
  it("lists only live requests, oldest first, with their dates", () => {
    renderTable([
      OPERATOR,
      liveRequest("newer", "Newer Requester", { createdAt: iso(-1 * DAY) }),
      liveRequest("older", "Older Requester", { createdAt: iso(-5 * DAY) }),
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

  it("approves with Staff unless the approver picks another role", async () => {
    actions.approveAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda"), liveRequest("r2", "Ahmad Faiz")]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    const first = screen.getByRole("dialog");
    expect(within(first).getByRole("radio", { name: /^Staff/ })).toBeChecked();
    await user.click(within(first).getByRole("button", { name: /Approve & Send Invitation/ }));

    expect(actions.approveAccessRequest).toHaveBeenLastCalledWith("r1", "STAFF");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/Nurul Huda is approved as Staff/);

    await user.click(within(panel()).getByRole("button", { name: "Approve Ahmad Faiz's request" }));
    const second = screen.getByRole("dialog");
    await user.click(within(second).getByRole("radio", { name: /^Animal Manager/ }));
    await user.click(within(second).getByRole("button", { name: /Approve & Send Invitation/ }));

    expect(actions.approveAccessRequest).toHaveBeenLastCalledWith("r2", "ANIMAL_MANAGER");
    expect(actions.approveAccessRequest).toHaveBeenCalledTimes(2);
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

  it("shows the email failure when an approval only half succeeds", async () => {
    const warning =
      'Request approved, but the invitation email failed to send (bounced). Use "Resend" on their row.';
    actions.approveAccessRequest.mockResolvedValue({ success: true, error: warning, status: 200 });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Approve & Send Invitation/ }));

    expect(screen.getByRole("status")).toHaveTextContent(warning);
  });

  it("shows a refused approval once its dialog has closed", async () => {
    actions.approveAccessRequest.mockResolvedValue({
      success: false,
      error: "This request was already handled, or it has lapsed. Refresh the list.",
      status: 409,
    });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Approve Nurul Huda's request" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Approve & Send Invitation/ }));

    // The banner sits behind the modal: a dialog that stayed open would hide the refusal.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/already handled, or it has lapsed/);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("asks before rejecting, says the record is kept, and sends nothing on cancel", async () => {
    actions.rejectAccessRequest.mockResolvedValue({ success: true, status: 200 });
    const user = setupUser();
    renderTable([OPERATOR, liveRequest("r1", "Nurul Huda")]);

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    let dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/kept on record/);
    expect(actions.rejectAccessRequest).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(actions.rejectAccessRequest).not.toHaveBeenCalled();

    await user.click(within(panel()).getByRole("button", { name: "Reject Nurul Huda's request" }));
    dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Reject Request" }));

    expect(actions.rejectAccessRequest).toHaveBeenCalledTimes(1);
    expect(actions.rejectAccessRequest).toHaveBeenCalledWith("r1");
    expect(screen.getByRole("status")).toHaveTextContent(/Nurul Huda's request has been rejected/);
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

    expect(actions.rejectAccessRequest).toHaveBeenCalledWith("lapsed");
  });
});
