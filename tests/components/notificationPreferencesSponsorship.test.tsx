import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";

const actions = vi.hoisted(() => ({
  getNotificationPreferencesAction: vi.fn(),
  updateNotificationPreferencesAction: vi.fn(),
}));
vi.mock("@/actions/notifications", () => actions);

import { NotificationPreferencesClient } from "@/app/account/notifications/NotificationPreferencesClient";
import { setMockLocation } from "../setup/nextMocks";
import { renderWithLanguage, setupUser } from "./support/render";

/**
 * Tier 4: the sponsor photo-update option follows the flag (src/lib/sponsorshipFlag.ts), with
 * one exception. While sponsorship is off, an opted-in visitor keeps the switch, able to switch
 * off, not on, whichever link from a photo email they followed: only photo emails carry these
 * links, and a visitor who could not opt out would get photo mail again when sponsorship returns.
 */
function loadWith(photoUpdates: boolean, canEnable = true) {
  actions.getNotificationPreferencesAction.mockResolvedValue({
    success: true,
    maskedEmail: "s***@example.com",
    canEnable,
    preferences: { photoUpdates, newsletter: true },
  });
}

const photoSwitch = () => screen.queryByRole("switch", { name: /photo updates/i });

describe("email preferences: sponsor photo updates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMockLocation("/account/notifications", "token=signed-token");
  });

  it("offers the switch while sponsorship is on", async () => {
    loadWith(false);
    renderWithLanguage(<NotificationPreferencesClient sponsorshipEnabled />);
    expect(await screen.findByRole("switch", { name: /newsletter/i })).toBeInTheDocument();
    expect(photoSwitch()).toBeEnabled();
  });

  it("hides it from a supporter who is not opted in while sponsorship is off", async () => {
    loadWith(false);
    renderWithLanguage(<NotificationPreferencesClient />);
    expect(await screen.findByRole("switch", { name: /newsletter/i })).toBeInTheDocument();
    expect(photoSwitch()).not.toBeInTheDocument();
  });

  // "Manage email preferences" in the HTML photo email, and the only link in its plain text,
  // carry no `unsubscribe=photo` (src/lib/email.ts).
  it("keeps it, switchable off, for an opted-in visitor from the manage link while sponsorship is off", async () => {
    loadWith(true);
    renderWithLanguage(<NotificationPreferencesClient />);
    expect(await screen.findByRole("switch", { name: /photo updates/i })).toBeChecked();
    expect(photoSwitch()).toBeEnabled();
  });

  it("leaves the switch on screen, off and locked, once it is turned off with sponsorship off", async () => {
    loadWith(true);
    actions.updateNotificationPreferencesAction.mockResolvedValue({
      success: true,
      preferences: { photoUpdates: false, newsletter: true },
    });
    renderWithLanguage(<NotificationPreferencesClient />);
    const user = setupUser();

    await user.click(await screen.findByRole("switch", { name: /photo updates/i }));

    expect(actions.updateNotificationPreferencesAction).toHaveBeenCalledWith("signed-token", {
      photoUpdates: false,
    });
    await waitFor(() => expect(photoSwitch()).not.toBeChecked());
    expect(photoSwitch()).toBeDisabled();
  });

  it("keeps it, switchable off, for a photo email's unsubscribe link while sponsorship is off", async () => {
    setMockLocation("/account/notifications", "token=signed-token&unsubscribe=photo");
    loadWith(true);
    renderWithLanguage(<NotificationPreferencesClient />);
    expect(await screen.findByRole("switch", { name: /photo updates/i })).toBeChecked();
    expect(photoSwitch()).toBeEnabled();
  });
});
