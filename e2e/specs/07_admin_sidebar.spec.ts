import { test, expect } from "../fixtures/authFixture";

/** Layout only a browser has: what a click on the sidebar reaches, and what fits. */
test.describe("the admin sidebar", () => {
  test("opens a section from every icon while collapsed", async ({ adminPage: page }) => {
    await page.goto("/admin/pets");
    const links = page.getByRole("navigation", { name: "Admin Tabs" }).getByRole("link");
    await expect(links).toHaveCount(9);
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
    await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toBeAttached();

    // A trial click fails when another element would receive it.
    for (const link of await links.all()) await link.click({ trial: true, timeout: 5_000 });
  });

  test("shows every section on a small laptop", async ({ adminPage: page }) => {
    // What 1366 x 768 leaves once the browser's own bars are drawn.
    await page.setViewportSize({ width: 1366, height: 657 });
    await page.goto("/admin/pets");
    const links = page.getByRole("navigation", { name: "Admin Tabs" }).getByRole("link");
    await expect(links).toHaveCount(9);
    await expect(links.last()).toBeInViewport({ ratio: 1 });
  });
});
