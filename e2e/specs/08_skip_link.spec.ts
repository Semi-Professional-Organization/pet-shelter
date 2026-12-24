import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures/authFixture";

/**
 * Golden path 8 — a keyboard user passes the navigation.
 *
 * Tier 4 proves the link comes first and names a target. Only a browser moves the keyboard position
 * on a fragment jump and scrolls under a sticky header.
 */
const SKIP = /^(skip to main content|langkau ke kandungan utama)$/i;

const focusIsInContent = (page: Page) =>
  page.evaluate(() => {
    const content = document.getElementById("main-content");
    return document.activeElement !== content && !!content?.contains(document.activeElement);
  });

/** How far the content's top edge sits below the sticky header's bottom edge. Negative is hidden. */
const clearance = (page: Page) =>
  page.evaluate(() => {
    const header = [...document.querySelectorAll("header")].find(
      (el) => getComputedStyle(el).position === "sticky"
    )!;
    const content = document.getElementById("main-content")!;
    return content.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
  });

async function skipsTheNavigation(page: Page) {
  // The overlay of `next dev` has buttons of its own, which can sit before the page's.
  await page.addStyleTag({ content: "nextjs-portal { display: none }" });
  // Smooth scrolling would let the header check below read the page before it has moved.
  await page.addStyleTag({ content: "html { scroll-behavior: auto !important }" });

  const link = page.getByRole("link", { name: SKIP });
  await expect(link).not.toBeInViewport();

  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(link).not.toBeInViewport();
  expect(await clearance(page)).toBeGreaterThanOrEqual(-1);

  await page.keyboard.press("Tab");
  expect(await focusIsInContent(page)).toBe(true);
}

for (const width of [320, 1280]) {
  test.describe(`skip link at ${width}px`, () => {
    test.use({ viewport: { width, height: 720 } });

    for (const language of ["en", "ms"] as const) {
      test(`passes the public navigation (${language})`, async ({ page }) => {
        await page.addInitScript((lang) => localStorage.setItem("hope_for_strays_lang", lang), language);
        await page.goto("/faq");
        await expect(page.locator("html")).toHaveAttribute("lang", language);

        await skipsTheNavigation(page);
      });
    }

    test("passes the staff sidebar and header", async ({ adminPage }) => {
      await adminPage.goto("/admin/pets");
      await adminPage.getByPlaceholder(/filter by name or breed/i).waitFor({ timeout: 30_000 });

      await skipsTheNavigation(adminPage);
    });
  });
}

/** A jump by the browser itself would add a history entry that Next's router ignores on Back. */
test("Back returns to a page left after using the skip link", async ({ adminPage: page }) => {
  for (const [path, next] of [
    ["/faq", "/transparency"],
    ["/admin/pets", "/admin/applications"],
  ]) {
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 });
    const link = page.getByRole("link", { name: SKIP });
    await expect(link).toBeAttached({ timeout: 30_000 });
    const before = await title.innerText();

    await link.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
    await page.getByRole("navigation").locator(`a[href="${next}"]`).click();
    await expect(page).toHaveURL(next);
    await expect(title).not.toHaveText(before);

    await page.goBack();
    await expect(page).toHaveURL(path);
    await expect(title).toHaveText(before);
  }
});
