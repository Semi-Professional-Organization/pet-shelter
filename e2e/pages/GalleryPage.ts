import { expect, type Page, type Locator } from "@playwright/test";

/** The catalogue at `/pets`: its filters, its grid, and the address bar that mirrors them. */
export class GalleryPage {
  constructor(private readonly page: Page) {}

  /**
   * Opens the catalogue and waits until its controls answer.
   *
   * The controls are server-rendered, so they are visible before React is attached, and input sent
   * in that gap tests hydration rather than the filters. Opening and closing the quiz is a control
   * that touches no filter, so the URL under test is left as it was given.
   */
  async goto(query = ""): Promise<void> {
    await this.page.goto(`/pets${query ? `?${query}` : ""}`);
    const quiz = this.page.getByRole("dialog");
    await expect(async () => {
      await this.page.getByRole("main").getByRole("button", { name: /match quiz/i }).click({ timeout: 1_000 });
      await expect(quiz).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await this.page.keyboard.press("Escape");
    await expect(quiz).toBeHidden();
  }

  searchBox(): Locator {
    return this.page.getByRole("textbox", { name: "Search", exact: true });
  }

  trackTab(name: RegExp): Locator {
    return this.page.getByRole("group", { name: /filter by care track/i }).getByRole("button", { name });
  }

  genderSelect(): Locator {
    return this.page.getByLabel("Gender", { exact: true });
  }

  placementSelect(): Locator {
    return this.page.getByLabel("Looking to", { exact: true });
  }

  /** An animal's card, by the name in its heading. */
  card(petName: string): Locator {
    return this.page.getByRole("heading", { level: 3, name: petName, exact: true });
  }

  /**
   * Counts the server renders of `/pets` the browser asks for from now on. The count is read after a
   * quiet half second, because a filter change reaches the address bar before a request it caused.
   *
   * ceiling: a request sent later than that is missed, and a link prefetch of `/pets` would count.
   * These specs run on `next dev`, which does not prefetch.
   */
  countServerRenders(): () => Promise<number> {
    let count = 0;
    this.page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/pets" && url.searchParams.has("_rsc")) count += 1;
    });
    return async () => {
      await this.page.waitForTimeout(500);
      return count;
    };
  }
}
