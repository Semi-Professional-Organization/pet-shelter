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

/**
 * The home hero copy against its animal cut-outs. From `xl` the cut-outs sit
 * absolutely around the copy, so copy that wraps to more lines grows into
 * them — the Malay headline is a line longer than the English one, and the
 * button then lands on the bottom pair. Below `xl` they are a row in the flow
 * after the button. Measured at a laptop-short 720px viewport, where the copy
 * has the least room, in both languages.
 */
test.describe("home hero copy", () => {
  for (const language of ["en", "ms"] as const) {
    test(`never covers the animal pictures (${language})`, async ({ page }) => {
      await page.addInitScript((lang) => localStorage.setItem("hope_for_strays_lang", lang), language);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", language);

      const title = page.getByRole("heading", { level: 1 });
      for (const width of [320, 375, 768, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 720 });
        await expect(title).toBeVisible();

        const overlap = await title.evaluate((h1) => {
          // The title, the paragraph and the button, each on its own: the
          // wrapper they share also holds the below-`xl` picture row.
          const copy = [...h1.parentElement!.querySelectorAll(":scope > h1, :scope > p, :scope a")].map((el) => {
            const r = el.getBoundingClientRect();
            // The button draws outline-2 with outline-offset-2 (buttonVariants),
            // extending 4px outside its box; it must clear the pictures too.
            const ring = el.tagName === "A" ? 4 : 0;
            return { name: el.tagName.toLowerCase(), left: r.left - ring, right: r.right + ring, top: r.top - ring, bottom: r.bottom + ring };
          });
          // Only the copy on screen at this width: the other one is display:none.
          const pictures = [...h1.closest("section")!.querySelectorAll('img[src*="cutouts"]')]
            .map((img) => img.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0);
          const areas: Record<string, number> = {};
          for (const c of copy) {
            areas[c.name] = Math.round(
              pictures.reduce((sum, r) => {
                const w = Math.min(c.right, r.right) - Math.max(c.left, r.left);
                const h = Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top);
                return sum + (w > 0 && h > 0 ? w * h : 0);
              }, 0)
            );
          }
          return { pictures: pictures.length, copy: copy.map((c) => c.name).join(","), areas };
        });

        expect(overlap.pictures, `pictures rendered at ${width}px`).toBe(8);
        expect(overlap.copy, `copy measured at ${width}px`).toBe("h1,p,a");
        expect(overlap.areas, `copy/picture overlap in px² at ${width}px`).toEqual({ h1: 0, p: 0, a: 0 });
      }
    });
  }
});
