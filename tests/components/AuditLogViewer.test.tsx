import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

  /** Review pass 1 of #463: the viewer holds the newest 250 entries, and the export said nothing of the rest. */
  it.each([
    [250, "tone-warning", /Older entries may be missing/],
    [249, "tone-success", /Exported 249 audit log record/],
  ])("tells a full audit trail from a cut one: %i entries", async (count, tone, text) => {
    const entry = { actorEmail: "a@example.test", actorRole: "SUPER_ADMIN", action: "SESSION_LOGIN", entity: "Session", entityId: "s", timestamp: "2026-12-23T00:00:00.000Z" };
    actions.fetchAuditLogsAction.mockResolvedValue({
      success: true,
      data: Array.from({ length: count }, (_, index) => ({ ...entry, id: `log-${index}` })),
    });
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    render(<AuditLogViewer />);
    await screen.findByText(new RegExp(`All Audit Records`));
    await waitFor(() => expect(screen.getAllByText(/SESSION_LOGIN/).length).toBeGreaterThan(0));
    await setupUser().click(screen.getByRole("button", { name: /Export .*(Audit|Trail)/i }));

    expect(await noticeWith(text)).toHaveClass(tone);
  });
});
