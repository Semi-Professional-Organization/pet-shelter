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
        // Every visible block in the bar (brand, nav, the Match Quiz / language / theme cluster).
        const row = el.firstElementChild!;
        const outside = [...row.children]
          .map((child) => child.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.top < bar.top - 0.5 || r.bottom > bar.bottom + 0.5)).length;
        return { lines, outside };
      });

      expect(fit.lines.length).toBeGreaterThan(0);
      for (const n of fit.lines) expect(n).toBeLessThanOrEqual(2);
      expect(fit.outside).toBe(0);
    });
  }
});

/**
 * The phone header. The brand name may wrap here (WCAG 1.4.10, reflow at
 * 320 CSS px, which is also 1280px at 400% zoom): when it could not, the
 * header outgrew the page and pushed the menu button off-screen.
 */
test.describe("phone header at 320px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const language of ["en", "ms"] as const) {
    test(`scrolls no sideways and shows the menu button (${language})`, async ({ page }) => {
      await page.addInitScript((lang) => localStorage.setItem("hope_for_strays_lang", lang), language);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", language);

      const menu = page.locator("header").first().getByRole("button", { name: /^(open navigation menu|buka menu navigasi)$/i });
      await expect(menu).toBeVisible();
      const box = await menu.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
  }
});
