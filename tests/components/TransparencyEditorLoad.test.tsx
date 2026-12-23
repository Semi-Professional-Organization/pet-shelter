import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const loadSnapshot = vi.hoisted(() => vi.fn());
vi.mock("@/actions/transparency", () => ({ getAdminTransparencySnapshotAction: loadSnapshot }));

import { TransparencyEditor } from "@/components/admin/TransparencyEditor";

describe("a transparency ledger that did not load (#433)", () => {
  it.each([
    ["the call fails", () => loadSnapshot.mockRejectedValue(new Error("network")), /could not load the ledger/i],
    ["the server refuses", () => loadSnapshot.mockResolvedValue({ success: false, error: "Not allowed" }), /not allowed/i],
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
