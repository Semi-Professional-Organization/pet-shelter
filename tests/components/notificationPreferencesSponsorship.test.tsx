import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

const actions = vi.hoisted(() => ({
  getNotificationPreferencesAction: vi.fn(),
  updateNotificationPreferencesAction: vi.fn(),
}));
vi.mock("@/actions/notifications", () => actions);

import { NotificationPreferencesClient } from "@/app/account/notifications/NotificationPreferencesClient";
import { setMockLocation } from "../setup/nextMocks";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: the sponsor photo-update option follows the flag (src/lib/sponsorshipFlag.ts), with
 * one exception. A visitor who followed a photo email's unsubscribe link (`unsubscribe=photo`)
 * and is still opted in keeps the switch while sponsorship is off, able to switch off, not on.
 * Opted in alone is not enough: `photoUpdates` defaults to true for every address.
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

  it("hides it from an opted-in visitor who came by any other link while sponsorship is off", async () => {
    loadWith(true);
    renderWithLanguage(<NotificationPreferencesClient />);
    expect(await screen.findByRole("switch", { name: /newsletter/i })).toBeInTheDocument();
    expect(photoSwitch()).not.toBeInTheDocument();
  });

  it("keeps it, switchable off, for a photo email's unsubscribe link while sponsorship is off", async () => {
    setMockLocation("/account/notifications", "token=signed-token&unsubscribe=photo");
    loadWith(true);
    renderWithLanguage(<NotificationPreferencesClient />);
    expect(await screen.findByRole("switch", { name: /photo updates/i })).toBeChecked();
    expect(photoSwitch()).toBeEnabled();
  });
});
