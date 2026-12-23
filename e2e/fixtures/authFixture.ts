import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * Members that `prisma/seed.ts` writes, who are also in the offline store. The passwords are
 * published in this repository, and production refuses them.
 */
export const SUPER_ADMIN = { email: "admin@hopeforstrays.org", password: "admin123" };
export const COORDINATOR = { email: "coordinator@hopeforstrays.org", password: "coord123" };
export const STAFF = { email: "staff@hopeforstrays.org", password: "staff123" };

/** Signs `page` in the way a person does. */
export async function signInThroughForm(page: Page, member = SUPER_ADMIN): Promise<void> {
  await page.goto("/admin/login");
  await page.getByLabel("Staff Email").fill(member.email);
  await page.getByLabel("Password", { exact: true }).fill(member.password);
  await page.getByRole("button", { name: "Sign In to Portal" }).click();
  // The console opens at the first section the member's role opens.
  await expect(page, "Sign-in did not open the console. Is the database seeded?").toHaveURL(
    /\/admin\/(?!login$)[a-z]+$/,
    { timeout: 30_000 }
  );
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * `test` whose browser is already signed in as the seeded Super Admin.
 *
 * The form is used once per worker, and every test starts from the cookie and local storage it left:
 * one account may sign in only five times a minute (`loginAction`). A test that signs out would end
 * the session for the tests after it, so it signs in for itself with `signInThroughForm`.
 *
 * Specs that need the public, signed-out experience keep using the plain `test` from
 * `@playwright/test`.
 *
 * ceiling: Playwright starts a new worker after a failed test, and that one signs in again. After
 * five failures within a minute the sign-in itself is refused, so read the first failures. Saving the
 * state to a file would lift it.
 */
export const test = base.extend<{ adminPage: Page }, { adminState: StorageState }>({
  // The second parameter is Playwright's `use`, renamed because it is passed
  // positionally and `react-hooks/rules-of-hooks` otherwise reads the call as a
  // misplaced React `use()` hook and fails the lint job.
  adminState: [
    async ({ browser }, provide, workerInfo) => {
      // A worker fixture does not get the project's `use` options by itself.
      const page = await browser.newPage({ baseURL: workerInfo.project.use.baseURL });
      await signInThroughForm(page);
      const state = await page.context().storageState();
      await page.close();
      await provide(state);
    },
    // Its own budget: the first sign-in also waits for `next dev` to compile the pages.
    { scope: "worker", timeout: 120_000 },
  ],
  storageState: ({ adminState }, provide) => provide(adminState),
  adminPage: ({ page }, provide) => provide(page),
});

export { expect };
