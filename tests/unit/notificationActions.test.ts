import { describe, it, expect } from "vitest";

import {
  getNotificationPreferencesAction,
  updateNotificationPreferencesAction,
} from "@/actions/notifications";
import { createNotificationToken } from "@/lib/notificationTokens";
import { getNotificationPreference } from "@/lib/server/notificationPreferences";

describe("Preference actions — token scoping", () => {

  it("accepts a manage token and masks the address it reports back", async () => {
    const token = createNotificationToken("longdonor@example.com", "manage");
    const result = await getNotificationPreferencesAction(token);

    expect(result.success).toBe(true);
    expect(result.preferences).toEqual({ photoUpdates: true, newsletter: true });
    // The token holder almost certainly owns the mailbox, but a leaked link
    // should not become a confirmed-address disclosure.
    expect(result.maskedEmail).toBe("lo*******@example.com");
    expect(result.maskedEmail).not.toContain("longdonor");
  });

  /**
   * An unsubscribe token rides in the `List-Unsubscribe` header, where mail
   * providers and anyone the message is forwarded to can read it. It may read,
   * and it may turn notifications OFF — but never back on.
   */
  it("lets an unsubscribe token read, but flags that it cannot re-enable", async () => {
    const token = createNotificationToken("donor@example.com", "unsubscribe");
    const result = await getNotificationPreferencesAction(token);

    expect(result.success).toBe(true);
    expect(result.canEnable).toBe(false);
  });

  it("lets an unsubscribe token turn notifications off", async () => {
    const token = createNotificationToken("leaving@example.com", "unsubscribe");
    const result = await updateNotificationPreferencesAction(token, { photoUpdates: false });

    expect(result.success).toBe(true);
    const preference = await getNotificationPreference("leaving@example.com");
    expect(preference.photoUpdates).toBe(false);
  });

  it("refuses to let an unsubscribe token switch notifications back ON", async () => {
    await updateNotificationPreferencesAction(
      createNotificationToken("resub@example.com", "manage"),
      { photoUpdates: false }
    );

    const weakToken = createNotificationToken("resub@example.com", "unsubscribe");
    const result = await updateNotificationPreferencesAction(weakToken, { photoUpdates: true });

    expect(result.success).toBe(false);
    const preference = await getNotificationPreference("resub@example.com");
    expect(preference.photoUpdates).toBe(false);
  });

  it("saves a change made with a manage token", async () => {
    const token = createNotificationToken("switcher@example.com", "manage");
    const result = await updateNotificationPreferencesAction(token, { photoUpdates: false });

    expect(result.success).toBe(true);
    expect(result.preferences).toEqual({ photoUpdates: false, newsletter: true });

    const stored = await getNotificationPreference("switcher@example.com");
    expect(stored.photoUpdates).toBe(false);
  });

  it("ignores non-boolean values rather than writing them through", async () => {
    const token = createNotificationToken("sanitised@example.com", "manage");
    const result = await updateNotificationPreferencesAction(token, {
      photoUpdates: "no" as unknown as boolean,
    });

    expect(result.success).toBe(true);
    expect(result.preferences?.photoUpdates).toBe(true);
  });

  it("explains an expired link instead of failing silently", async () => {
    const token = createNotificationToken("stale@example.com", "manage", -1000);
    const result = await getNotificationPreferencesAction(token);

    expect(result.success).toBe(false);
    expect(result.error).toContain("expired");
  });
});

/**
 * #293: the link ends in its token, so a chat app or mail client that takes the punctuation after a
 * link as part of it changes the token. The other half of the rule is that nothing else is
 * forgiven: `verifySignature` stays exact (#286).
 */
describe("Preference actions — punctuation picked up after the link (#293)", () => {
  const EMAIL = "pasted@example.com";
  const manage = () => createNotificationToken(EMAIL, "manage");

  it.each([")", ">", ",", ".", ";", "]", "'", '"', " ", "\n", ">.", ").  "])(
    "opens and saves with a trailing %j",
    async (suffix) => {
      const token = `${manage()}${suffix}`;

      expect((await getNotificationPreferencesAction(token)).success).toBe(true);
      expect((await updateNotificationPreferencesAction(token, { photoUpdates: false })).success).toBe(true);
      expect((await getNotificationPreference(EMAIL)).photoUpdates).toBe(false);
    }
  );

  const tamper = (token: string) => `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

  it.each<[string, (token: string) => string]>([
    ["a tampered signature", tamper],
    ["a tampered signature and a trailing )", (token) => `${tamper(token)})`],
    ["a ) before the signature", (token) => token.replace(".", ").")],
    ["a ) inside the signature", (token) => `${token.slice(0, -8)})${token.slice(-8)}`],
    ["a ) and then more text", (token) => `${token})0`],
    ["a leading <", (token) => `<${token}`],
    ["a trailing 0", (token) => `${token}0`],
    ["nothing but punctuation", () => ")>."],
  ])("still refuses %s", async (_label, alter) => {
    const token = alter(manage());

    expect((await getNotificationPreferencesAction(token)).success).toBe(false);
    expect((await updateNotificationPreferencesAction(token, { photoUpdates: false })).success).toBe(false);
    expect((await getNotificationPreference(EMAIL)).photoUpdates).toBe(true);
  });

  it("does not let trailing punctuation widen an unsubscribe link", async () => {
    const token = `${createNotificationToken(EMAIL, "unsubscribe")})`;

    expect((await getNotificationPreferencesAction(token)).canEnable).toBe(false);
    expect((await updateNotificationPreferencesAction(token, { newsletter: true })).success).toBe(false);
  });

  it("refuses a token that is not a string", async () => {
    const token = { length: 1 } as unknown as string;
    expect((await getNotificationPreferencesAction(token)).success).toBe(false);
  });

  // The token is the caller's, so its length is too. A backtracking /[...]+$/ is quadratic here.
  it("answers a very long run of punctuation promptly", async () => {
    const started = performance.now();
    expect((await getNotificationPreferencesAction(`${")".repeat(500_000)}0`)).success).toBe(false);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
