import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { setupUser } from "./support/render";

const actions = vi.hoisted(() => ({ fetchAuditLogsAction: vi.fn(), fetchDonationReceiptsAction: vi.fn() }));
vi.mock("@/actions/audit", () => ({ fetchAuditLogsAction: actions.fetchAuditLogsAction }));
vi.mock("@/actions/donations", () => ({ fetchDonationReceiptsAction: actions.fetchDonationReceiptsAction }));

import { AuditLogViewer } from "@/components/admin/AuditLogViewer";

/** A failed export was shown in the green panel, with a tick, that a finished one gets. */
describe("the audit log's export notice", () => {
  beforeEach(() => {
    actions.fetchAuditLogsAction.mockReset().mockResolvedValue({ success: true, data: [] });
    actions.fetchDonationReceiptsAction.mockReset();
  });

  async function exportDonations() {
    render(<AuditLogViewer />);
    await setupUser().click(await screen.findByRole("button", { name: /Export Donations/i }));
  }
  const noticeWith = async (text: RegExp) => {
    const shown = await screen.findByText(text);
    expect(screen.getAllByRole("status").some((region) => within(region).queryByText(text))).toBe(true);
    return shown.parentElement;
  };

  it("shows a failed read as an error", async () => {
    actions.fetchDonationReceiptsAction.mockResolvedValue({ success: false, error: "no database" });
    await exportDonations();

    const notice = await noticeWith(/Nothing was exported/);
    expect(notice).toHaveClass("tone-danger");
    expect(notice).not.toHaveClass("tone-success");
  });

  it("shows an export with nothing in it as a warning", async () => {
    actions.fetchDonationReceiptsAction.mockResolvedValue({ success: true, data: [] });
    await exportDonations();

    expect(await noticeWith(/No donation records found/)).toHaveClass("tone-warning");
  });
});
