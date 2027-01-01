import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const loadSnapshot = vi.hoisted(() => vi.fn());
const deleteExpense = vi.hoisted(() => vi.fn());
vi.mock("@/actions/transparency", () => ({
  getAdminTransparencySnapshotAction: loadSnapshot,
  deleteExpenseItemAction: deleteExpense,
}));

import { TransparencyEditor } from "@/components/admin/TransparencyEditor";

/** What a failed database read answers in production: success, and an empty ledger marked as unread. */
const UNREAD = {
  expenses: [], reports: [], impactStats: [], allocation: [], totalSen: 0, expenseCount: 0,
  hasMoreExpenses: false, lastExpenseDate: null, source: "unavailable",
};

/** A ledger that was read, holding one expense. */
const READ = {
  ...UNREAD,
  source: "database",
  expenseCount: 1,
  totalSen: 5000,
  expenses: [
    {
      id: "e1", category: "food", title: "Kibble", amountSen: 5000, date: "2026-12-01",
      vendorOrClinic: null, petName: null, receiptRef: null, isPublished: true,
    },
  ],
};

beforeEach(() => {
  loadSnapshot.mockReset();
  deleteExpense.mockReset();
});

describe("a transparency ledger that did not load (#433)", () => {
  it.each([
    ["the call fails", () => loadSnapshot.mockRejectedValue(new Error("network")), /could not load the ledger/i],
    ["the server refuses", () => loadSnapshot.mockResolvedValue({ success: false, error: "Not allowed" }), /not allowed/i],
    ["the database could not be read", () => loadSnapshot.mockResolvedValue({ success: true, data: UNREAD }), /could not be read/i],
  ])("says so instead of loading for ever or showing an empty ledger, when %s", async (_case, arrange, message) => {
    arrange();
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<TransparencyEditor />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/Loading transparency ledger/)).toBeNull();
    expect(screen.queryByText(/No expenses recorded yet/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Expense Ledger/i })).toBeNull();
  });
});

describe("a ledger that loaded once and then could not be read again (#433)", () => {
  it.each([
    ["the database could not be read", () => loadSnapshot.mockResolvedValue({ success: true, data: UNREAD })],
    ["the call fails", () => loadSnapshot.mockRejectedValue(new Error("network"))],
    ["the server refuses", () => loadSnapshot.mockResolvedValue({ success: false, error: "Not allowed" })],
  ])("keeps the draft and says that the change was saved, when %s", async (_case, failTheReRead) => {
    const user = userEvent.setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    loadSnapshot.mockResolvedValue({ success: true, data: READ });
    deleteExpense.mockResolvedValue({ success: true, persistedTo: "database" });
    render(<TransparencyEditor />);

    const title = await screen.findByLabelText(/what was purchased/i);
    await user.type(title, "Half typed");
    failTheReRead();
    await user.click(screen.getByRole("button", { name: /^delete$/i }));

    await screen.findByText(/expense removed from the ledger|could not reach the server/i);
    expect(screen.getByLabelText(/what was purchased/i)).toHaveValue("Half typed");
    expect(screen.getByRole("alert")).toHaveTextContent(/may be out of date/i);
    expect(screen.getByRole("status")).toHaveTextContent(/expense removed/i);
  });

  it("reads the ledger again from the notice, and drops the notice once it is read", async () => {
    const user = userEvent.setup();
    loadSnapshot.mockResolvedValueOnce({ success: true, data: UNREAD });
    render(<TransparencyEditor />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be read/i);

    loadSnapshot.mockResolvedValue({ success: true, data: READ });
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByRole("button", { name: /expense ledger/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
