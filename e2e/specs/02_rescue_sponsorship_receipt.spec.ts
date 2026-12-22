import { test, expect } from "@playwright/test";
import { DonatePage } from "../pages/DonatePage";
import { AdoptionPage } from "../pages/AdoptionPage";

/**
 * Golden path 2 — sponsoring a rescue, through to the pledge acknowledgement.
 *
 * No receipt may be issued here. The shelter is not a registered society and
 * issues no tax receipt at all (owner, 2026-11-05; #239). Until 2026-09-22 this path ended on an official `HFS-DON-*` e-receipt
 * the moment the form was submitted, before anyone had seen a bank statement;
 * this spec used to assert that, and so pinned the defect. An acknowledgement is
 * now sent when a coordinator confirms the transfer, and what this walks is the
 * chain up to that boundary — the deep link a pet profile emits, the tier
 * choice, the pledge, and an acknowledgement that is plainly not a receipt.
 */
/**
 * Sponsorship is off unless SPONSORSHIP_ENABLED is "true" (src/lib/sponsorshipFlag.ts);
 * playwright.config.ts hands the same value to the dev server. Only the two tests that need a
 * sponsor surface skip while it is off: the profile's sponsor link and the companion card. The
 * tier, frequency and pledge tests are the plain donation flow and run in both states. See
 * tasks/decisions/2026-12-22-sponsorship-is-off-behind-a-server-flag.md.
 */
const sponsorshipOff = process.env.SPONSORSHIP_ENABLED !== "true";
const SPONSORSHIP_OFF_REASON = "sponsorship is off; set SPONSORSHIP_ENABLED=true to run this test";

test.describe("rescue sponsorship", () => {
  test("carries an animal from its profile into the donation form", async ({ page }) => {
    test.skip(sponsorshipOff, SPONSORSHIP_OFF_REASON);
    const adoption = new AdoptionPage(page);
    await adoption.gotoPet("pet-001");
    await adoption.tab(/support/i).click();

    await adoption.sponsorLink("Bella").click();

    // The handoff `PetDetailView` builds and `DonationWidget` consumes.
    await expect(page).toHaveURL(/\/donate\?.*sponsorPetId=pet-001/);
    await expect(page.getByText(/Rescue Companion & Updates/).first()).toContainText("Bella");
  });

  test("prices each sponsorship tier", async ({ page }) => {
    const donate = new DonatePage(page);
    await donate.goto();

    await expect(donate.selectedAmount()).toHaveText(/RM 50\.00/);

    await donate.chooseTier(/Spay \/ Neuter Surgery Sponsorship/);
    await expect(donate.selectedAmount()).toHaveText(/RM 120\.00/);
  });

  test("switches between one-time and monthly giving", async ({ page }) => {
    const donate = new DonatePage(page);
    await donate.goto();

    await donate.chooseFrequency("monthly");

    await expect(donate.selectedAmount()).toHaveText(/\/ mo/);
  });

  test("dedicates a pledge to a specific animal", async ({ page }) => {
    // The companion card this asserts on is a sponsor perk, hidden while sponsorship is off.
    test.skip(sponsorshipOff, SPONSORSHIP_OFF_REASON);
    const donate = new DonatePage(page);
    await donate.goto();

    // Monthly first: the companion card that names the dedicated animal is only
    // rendered for monthly giving or the kibble tier, so on the default
    // one-time/vaccination pairing there is nothing on screen to assert against.
    await donate.chooseFrequency("monthly");
    await donate.dedicateTo("Bella");

    await expect(page.getByText(/Rescue Companion & Updates/).first()).toContainText("Bella");
  });

  test("records a pledge and issues no receipt before the transfer is confirmed", async ({ page }) => {
    const donate = new DonatePage(page);
    // A sponsor deep link. With sponsorship off the widget ignores both parameters and records a
    // plain gift on the default tier, which is still a pledge and still no receipt.
    await donate.goto("sponsorPetId=pet-001&tier=kibble");

    await donate.fillDonor({
      name: "E2E Golden Path Donor",
      email: "e2e-donor@example.test",
      phone: "012-345 6789",
    });
    await page.getByRole("button", { name: /complete donation pledge/i }).click();

    await expect(page.getByText(/your donation pledge has been recorded/i)).toBeVisible();

    // What the donor leaves with: a claim reference to quote on the transfer,
    // and their own name against it.
    await expect(page.getByText(/HFS-GFT-\d{8}-\d{6}/).first()).toBeVisible();
    await expect(page.getByText(/E2E Golden Path Donor/).first()).toBeVisible();
    await expect(page.getByText(/this is not a receipt/i)).toBeVisible();

    // And what they must not leave with. A supporter who has sent nothing yet
    // holding a numbered Section 44(6) document was the defect.
    await expect(page.getByText(/HFS-DON-/)).toHaveCount(0);
    // Exact text: the badge of the printable dossier that used to render here.
    // The page's FAQ still, correctly, says an e-Receipt is emailed later.
    await expect(page.getByText(/^official e-receipt$/i)).toHaveCount(0);
    await expect(page.getByText(/instantly on-screen/i)).toHaveCount(0);
  });
});
