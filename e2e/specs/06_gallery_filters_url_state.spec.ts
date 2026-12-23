import { test, expect } from "@playwright/test";
import { GalleryPage } from "../pages/GalleryPage";

/**
 * The catalogue's filters live in the address bar. Tier 4 checks the hook that keeps them there
 * against a double of `next/navigation`; only a browser has the real router, whose timing is what
 * dropped typed characters and lost one of two quick changes.
 *
 * Needs no database: the animals named here are in the fixtures and in the seed alike.
 */
test.describe("gallery filters and the address bar", () => {
  test("filters without asking the server to render the page again", async ({ page }) => {
    const gallery = new GalleryPage(page);
    await gallery.goto("utm_source=poster");
    const serverRenders = gallery.countServerRenders();
    await page.evaluate(() => window.scrollTo(0, 200));
    const historyLength = await page.evaluate(() => window.history.length);

    await gallery.genderSelect().selectOption("Male");

    await expect(page).toHaveURL(/\/pets\?utm_source=poster&gender=Male$/);
    await expect(gallery.card("Milo")).toBeVisible();
    await expect(gallery.card("Bella")).toBeHidden();
    // The scroll position and the history length are what a real navigation would have changed.
    expect(await page.evaluate(() => window.scrollY)).toBe(200);
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
    // A request sent late would otherwise be missed: the page is idle only once it has answered.
    await page.waitForLoadState("networkidle");
    expect(serverRenders()).toBe(0);
  });

  test("keeps every character of a search typed without pausing", async ({ page }) => {
    const gallery = new GalleryPage(page);
    await gallery.goto();
    const serverRenders = gallery.countServerRenders();

    await gallery.searchBox().pressSequentially("golden retriever", { delay: 0 });

    await expect(page).toHaveURL(/\/pets\?search=golden\+retriever$/);
    await expect(gallery.searchBox()).toHaveValue("golden retriever");
    await page.waitForLoadState("networkidle");
    expect(serverRenders()).toBe(0);
  });

  test("switches track in the grid and the address bar together", async ({ page }) => {
    const gallery = new GalleryPage(page);
    await gallery.goto();

    await gallery.trackTab(/in rehabilitation/i).click();

    await expect(page).toHaveURL(/\/pets\?track=rehabilitation$/);
    await expect(gallery.trackTab(/in rehabilitation/i)).toHaveAttribute("aria-pressed", "true");
    await expect(gallery.card("Tuah")).toBeVisible();
    await expect(gallery.card("Bella")).toBeHidden();
  });

  test("restores the filtered gallery on the way back from another page", async ({ page }) => {
    const gallery = new GalleryPage(page);
    await gallery.goto();
    await gallery.trackTab(/in rehabilitation/i).click();
    await expect(page).toHaveURL(/\/pets\?track=rehabilitation$/);

    await page.getByRole("banner").getByRole("link", { name: /donate/i }).first().click();
    await expect(page).toHaveURL(/\/donate$/);
    await page.goBack();

    await expect(page).toHaveURL(/\/pets\?track=rehabilitation$/);
    await expect(gallery.trackTab(/in rehabilitation/i)).toHaveAttribute("aria-pressed", "true");
    await expect(gallery.card("Tuah")).toBeVisible();
    await expect(gallery.card("Bella")).toBeHidden();
  });

  test("applies two changes made in the same tick", async ({ page }) => {
    const gallery = new GalleryPage(page);
    await gallery.goto();

    // Dispatched by hand: Playwright's own actions each take a round trip, so two of them are
    // never in one task.
    await page.evaluate(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      for (const [id, value] of [["filter-placement", "adopt"], ["filter-gender", "Male"]]) {
        const select = document.getElementById(id)!;
        setValue.call(select, value);
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    await expect(page).toHaveURL(/\/pets\?type=adopt&gender=Male$/);
    await expect(gallery.placementSelect()).toHaveValue("adopt");
    await expect(gallery.genderSelect()).toHaveValue("Male");
  });

  test("filters a shared link in the HTML the server sends", async ({ request }) => {
    const html = await (await request.get("/pets?track=rehabilitation")).text();
    // Markup only. The payload in the scripts carries every animal whatever the filter.
    const markup = html.replace(/<script[\s\S]*?<\/script>/g, "");

    expect(markup).toContain(">Tuah<");
    expect(markup).not.toContain(">Bella<");
  });
});
