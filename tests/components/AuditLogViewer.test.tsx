import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import type { AuditEntry } from "@/lib/domain/auditLog";
import { setupUser } from "./support/render";

const actions = vi.hoisted(() => ({ fetchAuditLogsAction: vi.fn(), fetchDonationReceiptsAction: vi.fn() }));
vi.mock("@/actions/audit", () => ({ fetchAuditLogsAction: actions.fetchAuditLogsAction }));
vi.mock("@/actions/donations", () => ({ fetchDonationReceiptsAction: actions.fetchDonationReceiptsAction }));
// Writes a file through `URL.createObjectURL`, which jsdom does not have.
vi.mock("@/lib/presentation/exportCsv", () => ({ exportReceiptsToCsv: vi.fn(), exportAuditLogsToCsv: vi.fn() }));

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
  const ENTRY: AuditEntry = {
    id: "log",
    actorId: "staff-1",
    actorEmail: "a@example.test",
    actorRole: "SUPER_ADMIN",
    action: "SESSION_LOGIN",
    entity: "Session",
    entityId: "s",
    createdAt: "2026-12-23T00:00:00.000Z",
  };
  const holdEntries = (count: number) =>
    actions.fetchAuditLogsAction.mockResolvedValue({
      success: true,
      data: Array.from({ length: count }, (_, index) => ({ ...ENTRY, id: `log-${index}` })),
    });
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
    holdEntries(count);
    render(<AuditLogViewer />);
    await screen.findByText(/All Audit Records/);
    await waitFor(() => expect(screen.getAllByText(/SESSION_LOGIN/).length).toBeGreaterThan(0));
    await setupUser().click(screen.getByRole("button", { name: /Export .*(Audit|Trail)/i }));

    expect(await noticeWith(text)).toHaveClass(tone);
  });

  /** Review pass 2 of #463: the first export's 4-second timer took the second one's warning down. */
  it("keeps a warning up past the end of an earlier notice", async () => {
    holdEntries(250);
    actions.fetchDonationReceiptsAction.mockResolvedValue({ success: true, data: [{ id: "receipt" }] });
    await exportDonations();
    await noticeWith(/from the donation ledger/);
    await setupUser().click(screen.getByRole("button", { name: /Export .*(Audit|Trail)/i }));
    await noticeWith(/Older entries may be missing/);

    await act(async () => new Promise((resolve) => setTimeout(resolve, 4200)));
    expect(screen.getByText(/Older entries may be missing/)).toBeInTheDocument();
  }, 15_000);
});

it("keeps volunteer applications out of the adoption tab", async () => {
  const deleted = (action: string, entity: string): AuditEntry => ({
    id: action,
    actorId: "staff-1",
    actorEmail: "a@example.test",
    actorRole: "SUPER_ADMIN",
    action,
    entity,
    entityId: "1",
    createdAt: "2026-12-23T00:00:00.000Z",
  });
  actions.fetchAuditLogsAction.mockReset().mockResolvedValue({
    success: true,
    data: [
      deleted("APPLICATION_DELETED", "AdoptionApplication"),
      deleted("VOLUNTEER_APPLICATION_DELETED", "VolunteerApplication"),
    ],
  });
  render(<AuditLogViewer />);
  expect(await screen.findByText("VOLUNTEER_APPLICATION_DELETED")).toBeInTheDocument();

  await setupUser().click(screen.getByRole("button", { name: /Adoptions & Pets/ }));
  expect(screen.getByText("APPLICATION_DELETED")).toBeInTheDocument();
  expect(screen.queryByText("VOLUNTEER_APPLICATION_DELETED")).not.toBeInTheDocument();
});
