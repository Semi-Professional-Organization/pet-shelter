import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { setupUser } from "./support/render";
import type { ReactElement } from "react";
import { signInAs } from "../setup/authSession";
import { ROLES, type Role } from "@/lib/security/permissions";

const settingsActions = vi.hoisted(() => ({
  loadShelterSettings: vi.fn(),
  updateShelterSettings: vi.fn(),
  sendTestEmailAction: vi.fn(),
  getVolunteerFormLinks: vi.fn(),
}));

// The role in the browser's copy of the session, which the form used to read for the QR
// codes. The form no longer asks it; the mock lets the last case hold it to that.
const browserSession = vi.hoisted(() => ({ role: null as string | null }));

vi.mock("@/actions/settings", () => settingsActions);
vi.mock("@/lib/client/adminAuth", () => ({
  useAdminAuth: () => ({
    user: browserSession.role
      ? { id: "usr-member", email: "member@hopeforstrays.org", name: "Test Member", role: browserSession.role }
      : null,
    isLoading: false,
  }),
}));
vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));

import AdminSettingsPage from "@/app/admin/settings/page";

/**
 * What /admin/settings shows a Volunteer Coordinator.
 *
 * The section opens for SEND_SHELTER_EMAIL, so a coordinator can send a test email. Every
 * other control needs MANAGE_SETTINGS, which a coordinator lacks, yet the whole form
 * rendered: filled from this browser's copy or the built-in defaults, because the read was
 * refused, with a "Save All Settings" that was refused too. The first case fails against
 * the page before 2026-10-19.
 */
async function renderSettingsAs(role: Role): Promise<void> {
  await signInAs(role);
  const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
  vi.mocked(findMemberAuthStateById).mockResolvedValue({
    role,
    status: "ACTIVE",
    name: "Test Member",
    email: "member@hopeforstrays.org",
  });

  // The page became a Server Component that gates and then renders the form; before, it
  // was the client form itself. Rendered either way so the old page can be held to this.
  const Page = AdminSettingsPage as unknown as () => ReactElement | Promise<ReactElement>;
  const isAsync = Page.constructor.name === "AsyncFunction";
  render(isAsync ? await Page() : <Page />);
}

describe("/admin/settings", () => {
  beforeEach(() => {
    localStorage.clear();
    settingsActions.loadShelterSettings.mockReset().mockResolvedValue({ settings: {}, source: "saved" });
    settingsActions.updateShelterSettings.mockReset();
    settingsActions.getVolunteerFormLinks.mockReset().mockResolvedValue({ volunteerFormResponsesUrl: "" });
  });

  it("shows a Volunteer Coordinator the test email tool and nothing it cannot save", async () => {
    await renderSettingsAs(ROLES.VOLUNTEER_COORDINATOR);

    expect(screen.queryByRole("button", { name: /Save All Settings/i })).toBeNull();
    expect(screen.queryByLabelText(/Resend API Key/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Send Test Email/i })).toBeInTheDocument();
    expect(settingsActions.loadShelterSettings).not.toHaveBeenCalled();
  });

  it("addresses a coordinator's test email to the coordinator, not to a hard-coded inbox", async () => {
    // The coordinator cannot read the shelter's notification address, so the default fell
    // through to a fixed personal Gmail address, and one click sent shelter mail there.
    await renderSettingsAs(ROLES.VOLUNTEER_COORDINATOR);

    expect(screen.getByPlaceholderText(/Enter test recipient email/i)).toHaveValue("member@hopeforstrays.org");
  });

  it("shows a Super Admin the whole form", async () => {
    await renderSettingsAs(ROLES.SUPER_ADMIN);

    expect(await screen.findByRole("button", { name: /Save All Settings/i })).toBeInTheDocument();
    expect(settingsActions.loadShelterSettings).toHaveBeenCalled();
  });

  it("lets a Super Admin edit the QR codes, whatever the browser's cached role says", async () => {
    // The QR controls were gated on the browser's copy of the session, so a stale one
    // locked a Super Admin out of them. Fails against the form that read it.
    browserSession.role = ROLES.STAFF;
    try {
      await renderSettingsAs(ROLES.SUPER_ADMIN);
      await setupUser().click(screen.getByRole("button", { name: /Donation & QR Codes/i }));

      expect(screen.queryByText(/can view these settings but not change them/)).toBeNull();
    } finally {
      browserSession.role = null;
    }
  });

  it("never defaults a Super Admin's notification or test email to a personal Gmail address (#272)", async () => {
    await renderSettingsAs(ROLES.SUPER_ADMIN);
    await setupUser().click(screen.getByRole("button", { name: /Transactional Email \(Resend\)/i }));

    const notificationInput = screen.getByLabelText(/Staff Notification Destination/i);
    const testRecipientInput = screen.getByPlaceholderText(/Enter test recipient email/i);

    expect(notificationInput).toHaveValue("applications@hopeforstrays.org");
    expect(testRecipientInput).toHaveValue("applications@hopeforstrays.org");
    expect((notificationInput as HTMLInputElement).placeholder).not.toMatch(/@gmail\.com/i);
    expect((testRecipientInput as HTMLInputElement).placeholder).not.toMatch(/@gmail\.com/i);
  });

  it("loads defaults into the form with an explicit save notice on Reset Defaults without writing to the server (#268)", async () => {
    settingsActions.loadShelterSettings.mockResolvedValue({
      settings: { shelterName: "Custom Sanctuary" },
      source: "saved",
    });

    await renderSettingsAs(ROLES.SUPER_ADMIN);
    const nameInput = await screen.findByLabelText(/Organisation \/ Sanctuary Name/i);
    await waitFor(() => expect(nameInput).toHaveValue("Custom Sanctuary"));

    await setupUser().click(screen.getByRole("button", { name: /Reset Defaults/i }));

    expect(nameInput).toHaveValue("Hope for Strays");
    expect(
      screen.getAllByRole("status").some((region) =>
        /Default values loaded into the form only.*Save All Settings/i.test(region.textContent ?? "")
      )
    ).toBe(true);
    expect(settingsActions.updateShelterSettings).not.toHaveBeenCalled();
  });

  it("overwrites a stale browser-cached personal notification email when hydrating from the server", async () => {
    localStorage.setItem(
      "hope_for_strays_settings_v2",
      JSON.stringify({ shelterNotificationEmail: "stale-personal@example.test" })
    );
    settingsActions.loadShelterSettings.mockResolvedValue({
      settings: { shelterNotificationEmail: "alerts@hopeforstrays.org" },
      source: "saved",
    });

    await renderSettingsAs(ROLES.SUPER_ADMIN);
    await setupUser().click(screen.getByRole("button", { name: /Transactional Email \(Resend\)/i }));

    await waitFor(() =>
      expect(screen.getByLabelText(/Staff Notification Destination/i)).toHaveValue(
        "alerts@hopeforstrays.org"
      )
    );
    expect(screen.getByPlaceholderText(/Enter test recipient email/i)).toHaveValue(
      "alerts@hopeforstrays.org"
    );
  });

  /**
   * A save writes every field, so one made before the saved values arrive puts this
   * browser's copy, or the shipped defaults, over the live ones: blank payment QR codes included.
   */
  describe("until the saved settings have loaded (#433)", () => {
    const saveButton = () => screen.getByRole("button", { name: /Save All Settings/i });
    const nameField = () => screen.getByLabelText(/Organisation \/ Sanctuary Name/i);
    const LIVE = {
      shelterName: "Live Sanctuary",
      email: "live@example.test",
      phone: "03-11111111",
      address: "1 Live Road",
      operatingHours: "Always open",
      adoptionFeeDog: "RM1",
      adoptionFeeCat: "RM1",
      duitNowQrUrl: "/uploads/live-duitnow.png",
    };

    it("keeps the fields and Save off while the load is running", async () => {
      let answer!: (value: unknown) => void;
      settingsActions.loadShelterSettings.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
      await renderSettingsAs(ROLES.SUPER_ADMIN);

      expect(nameField()).toBeDisabled();
      expect(saveButton()).toBeDisabled();
      // Seen, not only read out: greyed-out fields with old values in them need a reason.
      expect(screen.getByText(/Loading the saved settings/).closest(".sr-only")).toBeNull();

      await act(async () => answer({ settings: LIVE, source: "saved" }));

      expect(nameField()).toBeEnabled();
      expect(nameField()).toHaveValue("Live Sanctuary");
      expect(saveButton()).toBeEnabled();
    });

    it("switches the fields on only with the loaded values already in them", async () => {
      let answer!: (value: unknown) => void;
      settingsActions.loadShelterSettings.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
      await renderSettingsAs(ROLES.SUPER_ADMIN);
      const seenOnceEnabled: string[] = [];
      const observer = new MutationObserver(() => {
        if (!saveButton().matches(":disabled")) seenOnceEnabled.push((nameField() as HTMLInputElement).value);
      });
      observer.observe(document.body, { subtree: true, attributes: true, childList: true });

      // Outside act, which would run the later effects before the observer could look.
      answer({ settings: LIVE, source: "saved" });
      await waitFor(() => expect(seenOnceEnabled).not.toHaveLength(0));
      observer.disconnect();

      expect(seenOnceEnabled[0]).toBe("Live Sanctuary");
    });

    it.each([
      ["the call fails", () => settingsActions.loadShelterSettings.mockRejectedValue(new Error("network"))],
      ["the database could not be read", () => settingsActions.loadShelterSettings.mockResolvedValue({ source: "unavailable" })],
    ])("says so, and cannot save, when %s", async (_case, arrange) => {
      arrange();
      await renderSettingsAs(ROLES.SUPER_ADMIN);

      expect(await screen.findByRole("alert")).toHaveTextContent(/saved settings could not be loaded/i);
      expect(nameField()).toBeDisabled();
      expect(saveButton()).toBeDisabled();
    });

    it("opens the form when Try again loads them, and saves the live QR code back", async () => {
      settingsActions.loadShelterSettings.mockRejectedValueOnce(new Error("network"));
      settingsActions.loadShelterSettings.mockResolvedValueOnce({ settings: LIVE, source: "saved" });
      settingsActions.updateShelterSettings.mockResolvedValue({ success: true });
      const user = setupUser();
      await renderSettingsAs(ROLES.SUPER_ADMIN);

      await user.click(await screen.findByRole("button", { name: /Try again/i }));
      await waitFor(() => expect(saveButton()).toBeEnabled());
      expect(screen.queryByRole("alert")).toBeNull();
      await user.click(saveButton());

      await waitFor(() => expect(settingsActions.updateShelterSettings).toHaveBeenCalledOnce());
      expect(settingsActions.updateShelterSettings.mock.calls[0][0].duitNowQrUrl).toBe("/uploads/live-duitnow.png");
    });

    it("lets the first save through when nothing has been saved yet", async () => {
      // The row is created by the first save, so refusing it would lock a new shelter out.
      settingsActions.loadShelterSettings.mockResolvedValue({
        settings: { ...LIVE, shelterName: "Starting Name" },
        source: "unsaved",
      });
      settingsActions.updateShelterSettings.mockResolvedValue({ success: true });
      await renderSettingsAs(ROLES.SUPER_ADMIN);
      await waitFor(() => expect(saveButton()).toBeEnabled());

      expect(nameField()).toHaveValue("Starting Name");
      await setupUser().click(saveButton());

      await waitFor(() => expect(settingsActions.updateShelterSettings).toHaveBeenCalledOnce());
    });

    it("says so when the save itself never gets an answer", async () => {
      settingsActions.loadShelterSettings.mockResolvedValue({ settings: LIVE, source: "saved" });
      settingsActions.updateShelterSettings.mockRejectedValue(new Error("network"));
      vi.spyOn(console, "error").mockImplementation(() => {});
      await renderSettingsAs(ROLES.SUPER_ADMIN);
      await waitFor(() => expect(saveButton()).toBeEnabled());

      await setupUser().click(saveButton());

      expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach the server/i);
      expect(saveButton()).toBeEnabled();
    });
  });
});
