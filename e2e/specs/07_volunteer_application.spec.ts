import { test, expect } from "@playwright/test";
import { resolveE2eDatabaseUrl } from "../../prisma/env";
import { COORDINATOR, signInThroughForm } from "../fixtures/authFixture";

/**
 * Golden path 7 — a visitor applies to volunteer, and the coordinator reads and deletes the
 * application (#264).
 */
test("an application sent from the public page reaches the coordinator, who deletes it", async ({ page }) => {
  // With no database an application is refused rather than kept in memory. CI always has one.
  test.skip(!resolveE2eDatabaseUrl() && !process.env.CI, "needs a local database");

  // A new name on each attempt, so that a retry cannot find the row an earlier one left.
  const name = `Probe Applicant ${Date.now()}`;

  await page.goto("/get-involved");
  await page.getByRole("link", { name: "Apply to volunteer" }).click();
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Phone number").fill("012-345 6789");
  await page.getByLabel("Email").fill("applicant@volunteer.probe.test");
  await page.getByRole("checkbox", { name: "Regular sessions" }).check();
  await page.getByRole("checkbox", { name: "Saturday" }).check();
  await page.getByRole("checkbox", { name: /The shelter may keep these details/ }).check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/We have your application/)).toBeFocused();

  await signInThroughForm(page, COORDINATOR);
  await page.getByRole("link", { name: "Volunteers", exact: true }).click();
  const card = page.getByRole("listitem").filter({ hasText: name });
  await expect(card).toContainText("Sat");

  await card.getByRole("button", { name: `Delete ${name}'s application` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  // An open dialog hides the list behind it, so the card would count as gone before it was.
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2 })).toBeFocused();
});

for (const language of ["en", "ms"]) {
  test(`the form fits a 320px screen in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript((lang) => localStorage.setItem("hope_for_strays_lang", lang), language);
    await page.goto("/get-involved");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await page.getByRole("button", { name: language === "en" ? "Send" : "Hantar" }).click();
    await expect(page.locator("#volunteer-form").getByRole("alert").first()).toBeVisible();

    // The card cuts off what does not fit, so the page alone would not show a form that is too wide.
    for (const part of [page.locator("html"), page.locator("#volunteer-form [data-slot=card]")]) {
      expect(await part.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}
