import { test, expect, type Page } from "@playwright/test";
import axe from "axe-core";

/**
 * Text contrast (WCAG 1.4.3) and reflow at 320px (WCAG 1.4.10), on rendered pages.
 *
 * `designSystemGuards` measures pairs of tokens that somebody listed. Only a browser knows which
 * ground a text landed on: until 2026-12-23 that suite was green over a fee label at 3.6:1.
 *
 * ceiling: each page is measured as it loads. Text that appears after a click, on hover, behind a
 * sign-in or an emailed link, or in the admin area is not seen. axe gives no ratio for text that is
 * partly covered or lies over a photo or a gradient, and such text is skipped here.
 */
const PAGES = [
  "/",
  "/pets",
  "/pets/pet-001",
  "/adopt",
  "/adoption",
  "/applications/track",
  "/bulletins",
  "/donate",
  "/faq",
  "/get-involved",
  "/needs",
  "/privacy",
  "/sponsor/login",
  "/sponsors",
  "/terms",
  "/transparency",
];

async function open(page: Page, path: string, theme: "light" | "dark", language: "en" | "ms") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    ([storedTheme, storedLanguage]) => {
      localStorage.setItem("hope_for_strays_theme", storedTheme);
      localStorage.setItem("hope_for_strays_lang", storedLanguage);
    },
    [theme, language]
  );
  const response = await page.goto(path);
  // The default 404 page has a heading and enough readable text to pass everything below.
  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Every text axe can put a number on: how many pass in the page's own content, and which fall short. */
async function measureContrast(page: Page) {
  await page.evaluate(axe.source);
  return page.evaluate(async () => {
    const { axe: runner } = window as unknown as { axe: typeof axe };
    // A sighted reader sees `aria-hidden` text too, such as a count inside a tab.
    runner.configure({ rules: [{ id: "color-contrast", excludeHidden: false }] });
    const { passes, violations, incomplete } = await runner.run(document, {
      runOnly: ["color-contrast"],
    });
    const failures = [...violations, ...incomplete].flatMap(({ nodes }) =>
      nodes.flatMap((node) => {
        const { contrastRatio, expectedContrastRatio, fgColor, bgColor } = node.any[0]?.data ?? {};
        // axe reports a one-digit text as "incomplete" with its ratio, and text over a photo with 0.
        if (!contrastRatio || contrastRatio >= parseFloat(expectedContrastRatio)) return [];
        return [`${contrastRatio}:1 ${fgColor} on ${bgColor} ${node.html}`];
      })
    );
    const inMain = passes
      .flatMap(({ nodes }) => nodes)
      .filter(({ target }) => document.querySelector(String(target[0]))?.closest("main"));
    return { measured: inMain.length, failures };
  });
}

test.describe("text contrast", () => {
  for (const path of PAGES) {
    for (const theme of ["light", "dark"] as const) {
      test(`${path} has AA text contrast (${theme})`, async ({ page }) => {
        await open(page, path, theme, "en");
        const { measured, failures } = await measureContrast(page);
        // Guards the guard: an empty page has nothing to fail on. The navbar and footer do not count,
        // and the shortest page, `/applications/track`, has seven.
        expect(measured).toBeGreaterThan(5);
        expect(failures).toEqual([]);
      });
    }
  }
});

test.describe("phone width", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  // The second `/pets` has a filter on, which adds a reset button beside the species buttons.
  for (const path of ["/donate", "/get-involved", "/pets", "/pets?type=foster", "/transparency"]) {
    for (const language of ["en", "ms"] as const) {
      test(`${path} does not scroll sideways at 320px (${language})`, async ({ page }) => {
        await open(page, path, "light", language);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      });
    }
  }

  for (const language of ["en", "ms"] as const) {
    test(`the species buttons stay inside their frame at 320px (${language})`, async ({ page }) => {
      await open(page, "/pets", "light", language);
      const frame = page.getByRole("group", { name: "Filter by species" });
      await expect(frame).toBeVisible();
      expect(await frame.evaluate((group) => group.scrollWidth - group.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const language of ["en", "ms"] as const) {
    test(`the donate button shows its whole label at 320px (${language})`, async ({ page }) => {
      await open(page, "/donate", "light", language);
      const submit = page.getByRole("button", { name: /— RM \d+/ });
      await expect(submit).toBeVisible();
      const box = await submit.evaluate((button) => ({
        hidden: button.scrollWidth - button.clientWidth,
        left: button.getBoundingClientRect().left,
        right: button.getBoundingClientRect().right,
      }));
      expect(box.hidden).toBeLessThanOrEqual(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(320);
    });
  }
});
