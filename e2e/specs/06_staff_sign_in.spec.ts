import { test, expect, type BrowserContext } from "@playwright/test";
import { STAFF, signInThroughForm } from "../fixtures/authFixture";

/**
 * Golden path 6 — a member signs in, works, and signs out.
 *
 * Only a browser and a running server show that the cookie a Server Action sets comes back as it was,
 * and that the proxy, which Next bundles apart from the pages, reads the same session.
 * `/admin/members` is the one page both of them guard.
 *
 * Imports nothing from `src/`: this process has loaded `.env.local`, and the auth module would build
 * a database client from it.
 */
const MEMBERS = "/admin/members";
const SESSION_COOKIE = "hope_staff_session";

const sessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).find((cookie) => cookie.name === SESSION_COOKIE);

/** Whether the server sends the members page, whatever the page's scripts then do with it. */
async function sendsMembersPage(context: BrowserContext): Promise<boolean> {
  const response = await context.request.get(MEMBERS);
  return (await response.text()).includes("Review requests for access, invite shelter staff");
}

test("signs in through the form, opens the members page, and signing out ends the session", async ({
  page,
  context,
  browser,
}) => {
  await signInThroughForm(page);

  await page.goto(MEMBERS);
  await expect(page.getByRole("heading", { level: 1, name: "Staff & Permissions" })).toBeVisible();
  const cookie = await sessionCookie(context);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  // Somebody else's browser with a copy of the cookie: as good as the original until sign-out.
  const copy = await browser.newContext();
  await copy.addCookies([cookie!]);
  expect(await sendsMembersPage(copy)).toBe(true);

  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  // At once, not in time: the sign-in form says it is safe to walk away.
  expect(await sessionCookie(context)).toBeUndefined();

  expect(await sendsMembersPage(copy)).toBe(false);
  const copyPage = await copy.newPage();
  await copyPage.goto(MEMBERS);
  await expect(copyPage).toHaveURL(/\/admin\/login$/);
  await copy.close();
});

test("answers 403 to a member whose role does not open the members page", async ({ page }) => {
  await signInThroughForm(page, STAFF);

  const response = await page.goto(MEMBERS);

  // The status is the proxy's doing: it lets a session it cannot read through to the page, and by
  // the time the page refuses, a 200 has been sent.
  expect(response?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "You do not have access to this area" })).toBeVisible();
});
