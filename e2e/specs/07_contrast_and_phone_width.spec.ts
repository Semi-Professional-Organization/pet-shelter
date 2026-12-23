import { test, expect, type Page } from "@playwright/test";
import axe from "axe-core";

/**
 * Text contrast (WCAG 1.4.3) and reflow at 320px (WCAG 1.4.10), on rendered pages.
 *
 * `designSystemGuards` measures pairs of tokens that somebody listed. Only a browser knows which
 * ground a text landed on: until 2026-12-23 that suite was green over a fee label at 3.6:1.
 *
 * ceiling: each page is measured as it loads. Text that appears after a click, on hover or in the
 * admin area is not seen, and axe cannot judge text over a photo.
 */
const PAGES = [
  "/",
  "/pets",
  "/pets/pet-001",
  "/adopt",
  "/applications/track",
  "/bulletins",
  "/donate",
  "/faq",
  "/get-involved",
  "/needs",
  "/transparency",
  "/sponsors",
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
  await page.goto(path);
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Every text axe can put a number on: how many pass, and which fall short. */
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
    return { measured: passes.flatMap(({ nodes }) => nodes).length, failures };
  });
}

test.describe("text contrast", () => {
  for (const path of PAGES) {
    for (const theme of ["light", "dark"] as const) {
      test(`${path} reads at 4.5:1 or better (${theme})`, async ({ page }) => {
        await open(page, path, theme, "en");
        const { measured, failures } = await measureContrast(page);
        // Guards the guard: an empty or crashed page has nothing to fail on.
        expect(measured).toBeGreaterThan(25);
        expect(failures).toEqual([]);
      });
    }
  }
});

test.describe("phone width", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of ["/donate", "/get-involved", "/pets", "/transparency"]) {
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
