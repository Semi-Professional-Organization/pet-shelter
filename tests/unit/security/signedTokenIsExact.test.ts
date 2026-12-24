import { describe, it, expect } from "vitest";
import { signInAs } from "../../setup/authSession";
import { mockCookieStore } from "../../setup/nextMocks";
import { ROLES } from "@/lib/security/permissions";
import { STAFF_SESSION_COOKIE_NAME, readStaffSession } from "@/lib/server/auth";
import { sealSponsorSession, unsealSponsorSession } from "@/lib/security/sponsorSession";
import { createNotificationToken, verifyNotificationToken } from "@/lib/notificationTokens";

/**
 * #286: every signed token ends in its signature, so a lenient signature check made
 * `${token}0`, `${token}zz` and an uppercased signature all open the same session.
 * These go through the two token codecs that call verifySignature today, so a codec
 * that stops calling it fails here, and through Better Auth's own check of the staff cookie.
 *
 * ceiling: this covers the codecs only. It does not see the code that reads a token out
 * of a request (a cookie or query-string read that trimmed its input would pass here),
 * and a new token type has to be added to `tokens` by hand.
 */
const tokens: [string, () => string | Promise<string>, (token: string) => boolean | Promise<boolean>][] = [
  [
    "staff session",
    async () => {
      await signInAs(ROLES.VOLUNTEER_COORDINATOR);
      return mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value;
    },
    async (token) => (await readStaffSession(token)) !== null,
  ],
  [
    "sponsor session",
    () =>
      sealSponsorSession({
        typ: "sponsor",
        sponsorId: "sponsor-1",
        email: "sponsor@example.org",
        name: "Sponsor",
      }),
    (token) => unsealSponsorSession(token) !== null,
  ],
  [
    "notification link",
    () => createNotificationToken("adopter@example.org", "manage"),
    (token) => verifyNotificationToken(token, "manage").valid,
  ],
];

const upperCaseSignature = (token: string) => {
  const cut = token.lastIndexOf(".") + 1;
  return token.slice(0, cut) + token.slice(cut).toUpperCase();
};

const alterations: [string, (token: string) => string][] = [
  ["a trailing 0", (token) => `${token}0`],
  ["a trailing zz", (token) => `${token}zz`],
  ["a trailing newline", (token) => `${token}\n`],
  ["an uppercase signature", upperCaseSignature],
  ["a signature one character short", (token) => token.slice(0, -1)],
];

describe.each(tokens)("a %s is valid only as the exact string issued (#286)", (_name, issue, accepts) => {
  it("is accepted as issued", async () => {
    expect(await accepts(await issue())).toBe(true);
  });

  it.each(alterations)("is refused with %s", async (_label, alter) => {
    const token = await issue();
    expect(await accepts(token)).toBe(true);

    const altered = alter(token);
    expect(altered).not.toBe(token);
    expect(await accepts(altered)).toBe(false);
  });
});

it("a staff session is refused with any other last character in its signature", async () => {
  await signInAs(ROLES.VOLUNTEER_COORDINATOR);
  const cookie = mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)!.value;
  expect(cookie).toMatch(/=$/);
  const opened = [];
  for (const last of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/") {
    const altered = `${cookie.slice(0, -2)}${last}=`;
    if ((await readStaffSession(altered)) !== null) opened.push(altered);
  }
  expect(opened).toEqual([cookie]);
});
