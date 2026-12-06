import { test, expect, type Page } from "@playwright/test";

/**
 * Golden path 5 — the bilingual switcher.
 *
 * Both languages are a product requirement for a Malaysian shelter, not a
 * nicety. Tier 2 checks dictionary key parity; only a browser shows that
 * flipping the control re-renders the page and that the choice survives a
 * navigation.
 */
// The group is named in the page's language ("Language" / "Bahasa"), and the
// spec flips the page to Malay and back, so it matches either.
const toggle = (page: Page) => page.getByRole("group", { name: /^(language|bahasa)$/i }).first();

test.describe("bilingual switching", () => {
  test("starts in English with both languages offered", async ({ page }) => {
    await page.goto("/pets");

    await expect(toggle(page)).toBeVisible();
    await expect(toggle(page).getByRole("button", { name: "EN" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(toggle(page).getByRole("button", { name: "BM" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  test("re-renders the catalogue in Bahasa Malaysia", async ({ page }) => {
    await page.goto("/pets");
    // Level 1: on `/pets` the gallery is the page, so its title is the `h1`
    // ("Meet Our Animals", following the "Looking to" filter — see PetGallery).
    const galleryHeading = page.getByRole("heading", { level: 1 });
    const englishHeading = await galleryHeading.textContent();

    await toggle(page).getByRole("button", { name: "BM" }).click();

    await expect(toggle(page).getByRole("button", { name: "BM" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // Compared against the English text captured a moment ago rather than a
    // hardcoded Malay string, so the assertion survives a translator improving
    // the copy while still proving the switch re-rendered the page.
    await expect(galleryHeading).not.toHaveText(englishHeading ?? "__unset__");
  });

  test("remembers the choice across a navigation", async ({ page }) => {
    await page.goto("/pets");
    await toggle(page).getByRole("button", { name: "BM" }).click();
    await expect(toggle(page).getByRole("button", { name: "BM" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.goto("/donate");

    // Persisted to localStorage and a cookie, so a reader who switches once is
    // not silently switched back by following a link.
    await expect(toggle(page).getByRole("button", { name: "BM" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("sets the document language for assistive technology", async ({ page }) => {
    await page.goto("/pets");

    await toggle(page).getByRole("button", { name: "BM" }).click();

    // Without this a screen reader keeps reading Malay copy with English
    // pronunciation rules — the switch would be visual only.
    await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  });
});

/**
 * The desktop header at its narrowest. The full nav bar shows from Tailwind's
 * `lg` (1024px); below that the ☰ menu takes over. The owner's rule: a nav
 * label may wrap to two lines, never three, and nothing may poke out of the
 * 64px bar. Malay labels are longer, so both languages are measured.
 * Only a browser can measure wrapping, which is why this is not a Tier 4 test.
 */
test.describe("desktop header at 1024px", () => {
  test.use({ viewport: { width: 1024, height: 700 } });

  for (const language of ["en", "ms"] as const) {
    test(`fits its labels in two lines (${language})`, async ({ page }) => {
      await page.addInitScript((lang) => localStorage.setItem("hope_for_strays_lang", lang), language);
      await page.goto("/");
      // The stored language is applied after hydration; measuring before it
      // lands would measure the English header in the Malay case.
      await expect(page.locator("html")).toHaveAttribute("lang", language);

      const header = page.locator("header").first();
      const nav = header.getByRole("navigation");
      await expect(nav).toBeVisible();

      const fit = await header.evaluate((el) => {
        const bar = el.getBoundingClientRect();
        const items = [...el.querySelectorAll("nav > div > button, nav > a")];
        const lines = items.map((item) => {
          const lineHeight = parseFloat(getComputedStyle(item).lineHeight);
          return Math.round(item.getBoundingClientRect().height / lineHeight);
        });
        const brand = el.querySelector('a[href="/"]')!.getBoundingClientRect();
        return { lines, brandInside: brand.top >= bar.top && brand.bottom <= bar.bottom };
      });

      expect(fit.lines.length).toBeGreaterThan(0);
      for (const n of fit.lines) expect(n).toBeLessThanOrEqual(2);
      expect(fit.brandInside).toBe(true);
    });
  }
});
