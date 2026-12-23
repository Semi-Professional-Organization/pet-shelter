import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { signInAsAdmin } from "../../setup/authSession";

const memberStore = vi.hoisted(() => ({ findMemberAuthStateById: vi.fn() }));
vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: memberStore.findMemberAuthStateById,
}));

import * as applications from "@/actions/applications";
import * as audit from "@/actions/audit";
import * as bulletins from "@/actions/bulletins";
import * as donations from "@/actions/donations";
import * as faqs from "@/actions/faqs";
import * as members from "@/actions/members";
import * as pets from "@/actions/pets";
import * as settings from "@/actions/settings";
import * as sponsorships from "@/actions/sponsorships";
import * as transparency from "@/actions/transparency";
import { DELETE, POST } from "@/app/api/upload/route";
import { SessionCheckUnavailableError } from "@/lib/security/rbac";

/**
 * With the database down nobody can say who is signed in, so every staff action refuses, and says that
 * and not "you are not allowed" or "please try again".
 *
 * Every guard runs before the action reads its input, so the arguments here are empty on purpose.
 */
const OUTAGE = new SessionCheckUnavailableError().message;

const none = {} as never;
const ACTIONS: Record<string, () => Promise<unknown>> = {
  createPet: () => pets.createPet(none),
  updatePet: () => pets.updatePet("pet-001", none),
  toggleArchivePet: () => pets.toggleArchivePet("pet-001", true),
  deletePet: () => pets.deletePet("pet-001"),
  updatePetStatus: () => pets.updatePetStatus("pet-001", none),
  updateApplicationStatus: () => applications.updateApplicationStatus(none),
  scheduleApplicationInterview: () => applications.scheduleApplicationInterview(none),
  recordApplicationHomeVisit: () => applications.recordApplicationHomeVisit(none),
  deleteApplication: () => applications.deleteApplication("app-1"),
  listBulletinsAction: () => bulletins.listBulletinsAction(),
  createBulletinAction: () => bulletins.createBulletinAction(none),
  updateBulletinAction: () => bulletins.updateBulletinAction("b-1", none),
  setBulletinPublishedAction: () => bulletins.setBulletinPublishedAction("b-1", true),
  setBulletinPinnedAction: () => bulletins.setBulletinPinnedAction("b-1", true),
  deleteBulletinAction: () => bulletins.deleteBulletinAction("b-1"),
  getAdminTransparencySnapshotAction: () => transparency.getAdminTransparencySnapshotAction(),
  createExpenseItemAction: () => transparency.createExpenseItemAction(none),
  updateExpenseItemAction: () => transparency.updateExpenseItemAction("e-1", none),
  deleteExpenseItemAction: () => transparency.deleteExpenseItemAction("e-1"),
  saveImpactStatAction: () => transparency.saveImpactStatAction(none),
  deleteImpactStatAction: () => transparency.deleteImpactStatAction("k"),
  createFinancialReportAction: () => transparency.createFinancialReportAction(none),
  deleteFinancialReportAction: () => transparency.deleteFinancialReportAction("r-1"),
  updateShelterSettings: () => settings.updateShelterSettings(none),
  sendTestEmailAction: () => settings.sendTestEmailAction(none),
  listPendingDonationPledgesAction: () => donations.listPendingDonationPledgesAction(),
  reconcileDonationPledgeAction: () => donations.reconcileDonationPledgeAction(none),
  rejectDonationPledgeAction: () => donations.rejectDonationPledgeAction(none),
  fetchDonationReceiptsAction: () => donations.fetchDonationReceiptsAction(none),
  listPendingSponsorshipsAction: () => sponsorships.listPendingSponsorshipsAction(),
  reconcilePetSponsorshipAction: () => sponsorships.reconcilePetSponsorshipAction(none),
  rejectPetSponsorshipAction: () => sponsorships.rejectPetSponsorshipAction(none),
  createFaqAction: () => faqs.createFaqAction(none),
  updateFaqAction: () => faqs.updateFaqAction("f-1", none),
  toggleFaqPublishedAction: () => faqs.toggleFaqPublishedAction("f-1", true),
  reorderFaqAction: () => faqs.reorderFaqAction("f-1", none),
  deleteFaqAction: () => faqs.deleteFaqAction("f-1"),
  fetchAuditLogsAction: () => audit.fetchAuditLogsAction(),
  listMembers: () => members.listMembers(),
  inviteMember: () => members.inviteMember(none, none, none),
  resendInvitation: () => members.resendInvitation("usr-1"),
  updateMemberRole: () => members.updateMemberRole("usr-1", none),
  toggleMemberStatus: () => members.toggleMemberStatus("usr-1", none),
  approveAccessRequest: () => members.approveAccessRequest("usr-1", none, ""),
  rejectAccessRequest: () => members.rejectAccessRequest("usr-1", ""),
};

describe("a staff action during a database outage", () => {
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    memberStore.findMemberAuthStateById.mockResolvedValue({
      role: "ADMIN",
      status: "ACTIVE",
      name: "Dr. Sarah Tan",
      email: "admin@hopeforstrays.org",
    });
    await signInAsAdmin();
    memberStore.findMemberAuthStateById.mockRejectedValue(new Error("Can't reach database server"));
  });

  it.each(Object.entries(ACTIONS))("%s refuses and says why", async (_name, act) => {
    expect(await act()).toMatchObject({ success: false, error: OUTAGE });
  });

  it.each([
    ["POST", POST],
    ["DELETE", DELETE],
  ])("%s /api/upload answers 503, not 403", async (method, handler) => {
    const response = await handler(new NextRequest("http://localhost:3000/api/upload?filename=a.jpg", { method }));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "session_check_unavailable", detail: OUTAGE });
  });
});
