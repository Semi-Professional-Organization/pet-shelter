import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEV_SECRET_DEFAULTS,
  SecretConfigurationError,
  getBetterAuthSecret,
  getSessionSecret,
  resetSecretWarnings,
  assertSecretsConfigured,
  resolveSecret,
} from "@/lib/security/secrets";

const DEV_DEFAULT = "dev-only-insecure-test-secret-change-me";

const STRONG = "9f2c1d7a4b8e6035aa17cc93de40b52f7168e0d4";
/**
 * A placeholder an older `.env.example` published for the session secret: 49
 * characters, so it clears the length minimum and only the published list
 * refuses it. The generic quote and rotation cases below use it.
 */
const PLACEHOLDER = "replace-me-with-a-random-32-plus-character-secret";
/**
 * Development defaults of two secrets that no longer exist: `STAFF_INVITE_SECRET`
 * (#322) and `ADMIN_SECRET_KEY` (2026-12-23). Still public, in git history.
 */
const RETIRED_INVITE_DEFAULT = "dev-only-insecure-staff-invite-code-change-me";
const RETIRED_ADMIN_DEFAULT = "dev-only-insecure-admin-secret-key-change-me";

/**
 * Still in git history, so still public: placeholders from earlier versions of
 * .env.example, the hardcoded fallbacks the source used before 3b43293, and the
 * same for the two secrets that no longer exist, which stay refused in the slots
 * that remain.
 */
const PUBLISHED_VALUES = [
  PLACEHOLDER,
  "generate-a-secure-random-32-character-secret-key-here",
  "hope-for-strays-secret-key-32-chars-long-secure-salt!",
  "replace-me-with-a-random-admin-secret-key",
  "generate-a-secure-admin-secret-key-here",
  "hope_shelter_admin_secret_key_2026",
  "replace-me-with-a-random-staff-invite-code",
  RETIRED_INVITE_DEFAULT,
  RETIRED_ADMIN_DEFAULT,
];

describe("resolveSecret", () => {
  beforeEach(() => {
    resetSecretWarnings();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("production", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "production");
    });

    it("throws when the variable is unset", () => {
      vi.stubEnv("TEST_SECRET", undefined);

      expect(() => resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toThrow(
        SecretConfigurationError
      );
      expect(() => resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toThrow(
        /TEST_SECRET/
      );
    });

    it("throws when the variable is only whitespace", () => {
      vi.stubEnv("TEST_SECRET", "   ");

      expect(() => resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toThrow(
        SecretConfigurationError
      );
    });

    it("throws when the variable equals the documented development default", () => {
      vi.stubEnv("TEST_SECRET", DEV_DEFAULT);

      expect(() => resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toThrow(
        SecretConfigurationError
      );
    });

    it("throws when SESSION_SECRET is shorter than 32 characters", () => {
      vi.stubEnv("SESSION_SECRET", "too-short-for-an-hmac-key");

      expect(() => getSessionSecret()).toThrow(SecretConfigurationError);
      expect(() => getSessionSecret()).toThrow(/32/);
    });

    it("asks for 16 characters when a secret sets no minimum of its own", () => {
      vi.stubEnv("TEST_SECRET", "fifteen-letters");

      expect(() => resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toThrow(
        /TEST_SECRET is shorter than the required 16/
      );
    });

    it("returns a strong value unchanged", () => {
      vi.stubEnv("TEST_SECRET", STRONG);

      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT, minLength: 32 })).toBe(STRONG);
    });

    it("returns a strong SESSION_SECRET unchanged", () => {
      vi.stubEnv("SESSION_SECRET", STRONG);

      expect(getSessionSecret()).toBe(STRONG);
    });

    it("returns a strong BETTER_AUTH_SECRET unchanged", () => {
      vi.stubEnv("BETTER_AUTH_SECRET", STRONG);

      expect(getBetterAuthSecret()).toBe(STRONG);
    });

    it.each<[string, string | undefined, RegExp]>([
      ["unset", undefined, /is not set/],
      ["31 characters long", STRONG.slice(0, 31), /shorter than the required 32/],
      ["its own development default", DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET, /documented development default/],
      ["the session secret's development default", DEV_SECRET_DEFAULTS.SESSION_SECRET, /this repository publishes/],
      ...PUBLISHED_VALUES.map((value): [string, string, RegExp] => [
        `the published value ${value}`,
        value,
        /this repository publishes/,
      ]),
    ])("refuses BETTER_AUTH_SECRET when it is %s", (_label, value, reason) => {
      vi.stubEnv("BETTER_AUTH_SECRET", value);

      expect(() => getBetterAuthSecret()).toThrow(SecretConfigurationError);
      expect(() => getBetterAuthSecret()).toThrow(reason);
      expect(() => getBetterAuthSecret()).toThrow(/^BETTER_AUTH_SECRET is /);
    });

    it("never leaks the resolved value in the thrown message", () => {
      vi.stubEnv("TEST_SECRET", DEV_DEFAULT);

      try {
        resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT });
        expect.unreachable("resolveSecret should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(SecretConfigurationError);
        expect((error as Error).message).not.toContain(DEV_DEFAULT);
      }
    });
  });

  describe("development and test", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
    });

    it("returns the dev default when unset and warns exactly once per secret", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("TEST_SECRET", undefined);

      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toBe(DEV_DEFAULT);
      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toBe(DEV_DEFAULT);
      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT })).toBe(DEV_DEFAULT);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain("TEST_SECRET");
    });

    it("does not warn when a strong value is configured", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("TEST_SECRET", STRONG);

      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT, minLength: 32 })).toBe(STRONG);
      expect(warn).not.toHaveBeenCalled();
    });

    it("does not throw for a weak value, it degrades with a warning", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("TEST_SECRET", "short");

      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT, minLength: 32 })).toBe("short");
    });

    it("still resolves in NODE_ENV=test without throwing", () => {
      vi.stubEnv("NODE_ENV", "test");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", undefined);

      expect(getSessionSecret()).toBe(DEV_SECRET_DEFAULTS.SESSION_SECRET);
    });

    it.each(["development", "test"])("signs staff in on the development default with NODE_ENV=%s", (environment) => {
      vi.stubEnv("NODE_ENV", environment);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      expect(getBetterAuthSecret()).toBe(DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET);
    });
  });

  describe("named secret accessors", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    it("reads the environment on every call rather than caching at import time", () => {
      vi.stubEnv("SESSION_SECRET", `first-${STRONG}`);
      expect(getSessionSecret()).toBe(`first-${STRONG}`);

      vi.stubEnv("SESSION_SECRET", `second-${STRONG}`);
      expect(getSessionSecret()).toBe(`second-${STRONG}`);
    });

    it("trims surrounding whitespace from configured values", () => {
      vi.stubEnv("SESSION_SECRET", `  ${STRONG}  `);
      expect(getSessionSecret()).toBe(STRONG);
    });

    it("exposes development defaults that are clearly labelled as insecure", () => {
      for (const value of Object.values(DEV_SECRET_DEFAULTS)) {
        expect(value).toMatch(/dev-only-insecure/);
      }
      // Signing keys must satisfy their own minimum length even in development.
      expect(DEV_SECRET_DEFAULTS.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
      expect(DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET.length).toBeGreaterThanOrEqual(32);
    });

    it("does not resurrect the removed credential literals as defaults", () => {
      for (const value of Object.values(DEV_SECRET_DEFAULTS)) {
        expect(value).not.toBe("1234");
        expect(value).not.toBe("HOPE2026");
      }
    });
  });
});

describe("assertSecretsConfigured", () => {
  const STRONG_SESSION = "b41f8c02d97e653a1cf0a8b25d6e34917fa0c8b3e25d71f4";
  const STRONG_AUTH = "6d0e7b92c4f1583ab7d29e40c6f8135a92be07d4c1f36a58";

  /**
   * A secret that gates one feature, beside the real session secret. The rule for
   * them is the app's own
   * (tasks/decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md);
   * the app's own such secret, BETTER_AUTH_SECRET, has its tests beside these.
   */
  const featureSecret = () => resolveSecret("FEATURE_SECRET", { devDefault: DEV_DEFAULT });
  const WITH_A_FEATURE_SECRET = [
    { name: "SESSION_SECRET", accessor: getSessionSecret },
    { name: "FEATURE_SECRET", accessor: featureSecret, disables: "the example feature" },
  ];

  beforeEach(() => {
    resetSecretWarnings();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("production", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("BETTER_AUTH_SECRET", STRONG_AUTH);
    });

    it("passes, and logs nothing, when both secrets are strong", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(error).not.toHaveBeenCalled();
    });

    // A deployment that still sets a secret this app has stopped reading, as
    // production does until an operator deletes it, must boot exactly as one that
    // does not: nothing reads it, and nothing logs it.
    it.each([
      ["STAFF_INVITE_SECRET", "HOPE2026"],
      ["ADMIN_SECRET_KEY", "jkmpq2"],
      ["ADMIN_SECRET_KEY", RETIRED_ADMIN_DEFAULT],
    ])("ignores a leftover %s, whatever its value (%s)", (name, value) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv(name, value);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    it.each([
      ["unset", undefined, "not set"],
      ["short", "jkmpq2", "shorter than the required 32 characters"],
      ["its development default", DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET, "still set to the documented development default"],
      ["a published value", PLACEHOLDER, "set to a value this repository publishes"],
    ])("boots with BETTER_AUTH_SECRET %s, and logs that staff sign-in is disabled", (_label, value, reason) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("BETTER_AUTH_SECRET", value);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();

      expect(error).toHaveBeenCalledTimes(1);
      const logged = String(error.mock.calls[0][0]);
      expect(logged).toContain(`BETTER_AUTH_SECRET is ${reason}`);
      expect(logged).toContain("staff sign-in is disabled");
      if (value) expect(logged).not.toContain(value);
    });

    it("refuses to boot on a bad SESSION_SECRET, and does not blame a bad BETTER_AUTH_SECRET for it", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      expect(() => assertSecretsConfigured()).toThrow(
        /^Refusing to start: SESSION_SECRET unsafe for production\. 2 .*\n.*SESSION_SECRET is not set.*\n.*BETTER_AUTH_SECRET is not set/
      );
    });

    // Only the session secret may stop the boot
    // (tasks/decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md).
    // A weak feature secret used to return HTTP 500 on every public page.
    it("boots with a feature's secret unset, and logs which feature it disables", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("FEATURE_SECRET", undefined);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured(WITH_A_FEATURE_SECRET)).not.toThrow();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/FEATURE_SECRET is not set.*the example feature is disabled/)
      );
      // The accessor still refuses on every call: the feature stays off.
      expect(featureSecret).toThrow(SecretConfigurationError);
    });

    it("boots with a feature's secret weak, and never logs its value", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("FEATURE_SECRET", "jkmpq2");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured(WITH_A_FEATURE_SECRET)).not.toThrow();
      const logged = error.mock.calls.flat().join(" ");
      expect(logged).toMatch(/FEATURE_SECRET/);
      expect(logged).not.toMatch(/jkmpq2/);
    });

    it("does not say the site is serving when the session secret refuses the boot", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("FEATURE_SECRET", undefined);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured(WITH_A_FEATURE_SECRET)).toThrow(/2 authentication secret\(s\)/);
      expect(error).not.toHaveBeenCalled();
    });

    it("names only the fatal secret as the reason the boot is refused", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("FEATURE_SECRET", undefined);

      expect(() => assertSecretsConfigured(WITH_A_FEATURE_SECRET)).toThrow(
        /^Refusing to start: SESSION_SECRET unsafe for production\. 2 /
      );
    });

    it("refuses to boot when the session secret is unsafe", () => {
      vi.stubEnv("SESSION_SECRET", undefined);

      expect(() => assertSecretsConfigured()).toThrow(SecretConfigurationError);
      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET is not set/);
    });

    // One deploy cycle should be enough to fix every problem.
    it("reports every misconfigured secret at once, not just the first", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("FEATURE_SECRET", undefined);

      let message = "";
      try {
        assertSecretsConfigured(WITH_A_FEATURE_SECRET);
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/SESSION_SECRET/);
      expect(message).toMatch(/FEATURE_SECRET/);
      expect(message).toMatch(/2 authentication secret\(s\)/);
    });

    it("rejects a dev default copied verbatim into production", () => {
      vi.stubEnv("SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET);

      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET/);
    });

    it("never puts a secret value into the failure message", () => {
      // Distinctive values that cannot collide with the message's own wording.
      vi.stubEnv("SESSION_SECRET", "zqxvw1");
      vi.stubEnv("FEATURE_SECRET", "jkmpq2");

      let message = "";
      try {
        assertSecretsConfigured(WITH_A_FEATURE_SECRET);
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/FEATURE_SECRET is shorter than the required 16/);
      expect(message).not.toMatch(/zqxvw1/);
      expect(message).not.toMatch(/jkmpq2/);
    });

    // Matching case variants of a dev default would be a new boot refusal for
    // every secret, the outage this policy change removes; it stays exact.
    it("still boots a session secret that is only a case variant of its dev default", () => {
      vi.stubEnv("SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET.toUpperCase());

      expect(() => assertSecretsConfigured()).not.toThrow();
    });

    // The published list is matched exactly in letter case, for the same reason:
    // a case variant must not become a new way to refuse a secret.
    it("accepts a secret that is only a case variant of a published placeholder", () => {
      vi.stubEnv("SESSION_SECRET", PLACEHOLDER.toUpperCase());

      expect(getSessionSecret()).toBe(PLACEHOLDER.toUpperCase());
    });

    // What someone enters in a hosting dashboard meaning "empty". No real secret
    // is only quote marks, so reading these as unset changes none.
    it.each(['""', "''", '"', '" "', "``"])("treats a value of only quote marks (%s) as unset", (value) => {
      vi.stubEnv("SESSION_SECRET", value);

      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET is set to only quote marks/);
    });

    it.each([
      `"${PLACEHOLDER}"`,
      `'${PLACEHOLDER}'`,
      `""${PLACEHOLDER}""`,
      `"'${PLACEHOLDER}'"`,
      `"${PLACEHOLDER}`,
      `${PLACEHOLDER}'`,
    ])("refuses a published value wrapped in quotes (%s)", (value) => {
      vi.stubEnv("SESSION_SECRET", value);

      expect(() => getSessionSecret()).toThrow(/publishes/);
    });

    // `.env.example` publishes the default inside quotes; pasting that value
    // verbatim used to boot production on a key anyone can read here.
    it("refuses SESSION_SECRET set to its dev default with the quotes left on", () => {
      vi.stubEnv("SESSION_SECRET", `"${DEV_SECRET_DEFAULTS.SESSION_SECRET}"`);

      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET is still set to the documented/);
    });

    // Characters pasted from Word, Notion or a rendered page.
    const LDQ = String.fromCharCode(0x201c);
    const RDQ = String.fromCharCode(0x201d);
    const ZWSP = String.fromCharCode(0x200b);

    it("refuses a published value in curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", `${LDQ}${PLACEHOLDER}${RDQ}`);

      expect(() => getSessionSecret()).toThrow(/publishes/);
    });

    // Unicode categories, not a list: every quotation style is recognised.
    it.each([
      ["German low quotes", String.fromCharCode(0x201e), String.fromCharCode(0x201c)],
      ["guillemets", String.fromCharCode(0xab), String.fromCharCode(0xbb)],
      ["single guillemets", String.fromCharCode(0x2039), String.fromCharCode(0x203a)],
      ["CJK corner brackets", String.fromCharCode(0x300c), String.fromCharCode(0x300d)],
      ["fullwidth quotes", String.fromCharCode(0xff02), String.fromCharCode(0xff02)],
      ["a word joiner", "", String.fromCharCode(0x2060)],
    ])("refuses a published value wrapped in %s", (_label, open, close) => {
      vi.stubEnv("SESSION_SECRET", `${open}${PLACEHOLDER}${close}`);

      expect(() => getSessionSecret()).toThrow(/publishes/);
    });

    // Brackets are not quote marks: a bracketed secret is a secret, not unset, and
    // draws no "quote mark" warning.
    it.each([`[${STRONG_SESSION}]`, `(${STRONG_SESSION})`])("accepts a bracketed secret as is, without a quote warning (%s)", (value) => {
      vi.stubEnv("SESSION_SECRET", value);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(getSessionSecret()).toBe(value);
      expect(warn).not.toHaveBeenCalledWith(expect.stringMatching(/quote mark/));
    });

    it.each(["-c482_", "(1a95)", "'"])("keeps an accepted secret's interior punctuation (%s)", (interior) => {
      const value = `${STRONG_SESSION}${interior}${STRONG_SESSION}`;
      vi.stubEnv("SESSION_SECRET", value);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(getSessionSecret()).toBe(value);
    });

    it("refuses a session dev default in curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", `${LDQ}${DEV_SECRET_DEFAULTS.SESSION_SECRET}${RDQ}`);

      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET is still set to the documented/);
    });

    it.each([
      ["curly quotes", `${LDQ}${RDQ}`],
      ["a zero-width space", ZWSP],
    ])("treats a value of only %s as unset", (_label, value) => {
      vi.stubEnv("SESSION_SECRET", value);

      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET is set to only quote marks/);
    });

    it("warns, without the value, that an accepted secret keeps curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", `${LDQ}${STRONG_SESSION}${RDQ}`);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/SESSION_SECRET starts or ends with a quote mark/));
      expect(warn.mock.calls.flat().join(" ")).not.toContain(STRONG_SESSION);
    });

    // An interior run of edge characters must not make stripping quadratic. The
    // linear scan takes about 7 ms here; the quadratic regex it replaced took 80 s.
    // The bound is far above the first and far below the second, so a slow CI
    // runner cannot make it flaky.
    it("reads a value with a long interior run of spaces in linear time", () => {
      vi.stubEnv("SESSION_SECRET", "a" + " ".repeat(200_000) + "b");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const started = performance.now();

      getSessionSecret();
      expect(performance.now() - started).toBeLessThan(4000);
    });

    it("reads an accepted secret exactly, quotes included", () => {
      vi.stubEnv("SESSION_SECRET", `"${STRONG_SESSION}"`);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(getSessionSecret()).toBe(`"${STRONG_SESSION}"`);
    });

    // A published value that itself ends in an edge character must still match:
    // stripping the configured value alone would never find it.
    it("refuses a published value that ends in a quote mark", () => {
      vi.stubEnv("PROBE_SECRET", "pass'word'");

      expect(() =>
        resolveSecret("PROBE_SECRET", {
          devDefault: DEV_DEFAULT,
          minLength: 4,
          published: ["pass'word'"],
        })
      ).toThrow(/publishes/);
    });

    it.each(PUBLISHED_VALUES)("refuses SESSION_SECRET set to the published value %s", (value) => {
      vi.stubEnv("SESSION_SECRET", value);

      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET is set to a value this repository publishes/);
    });

    // Length is measured on the value as set. Measuring it without edge
    // characters refused a random key that happens to end in a quote mark.
    it("accepts a random secret whose 32nd character is a quote mark", () => {
      const value = `${STRONG_SESSION.slice(0, 31)}'`;
      vi.stubEnv("SESSION_SECRET", value);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(getSessionSecret()).toBe(value);
    });
  });

  describe("development", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
    });

    it("does not throw when secrets are unset, so local onboarding still works", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
    });

    it("falls back to the dev default for a quotes-only value, as the warning says", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", '""');

      expect(getSessionSecret()).toBe(DEV_SECRET_DEFAULTS.SESSION_SECRET);
    });

    it("says a published value is used as configured, not that a fallback is in use", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", PLACEHOLDER);

      expect(getSessionSecret()).toBe(PLACEHOLDER);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/publishes; using it as configured/));
      expect(warn).not.toHaveBeenCalledWith(expect.stringMatching(/fallback/));
    });

    it("warns again when the secret is rotated to another quoted value", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", '"a-long-quoted-session-secret-value"');
      getSessionSecret();
      vi.stubEnv("SESSION_SECRET", '"another-quoted-session-secret-value-here"');
      getSessionSecret();

      const quotedWarnings = warn.mock.calls.filter((c) => /starts or ends with a quote mark/.test(String(c[0])));
      expect(quotedWarnings).toHaveLength(2);
    });

    it("warns again when the secret is rotated to a different short length", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", "twelve-chars");
      getSessionSecret();
      vi.stubEnv("SESSION_SECRET", "q7z");
      getSessionSecret();

      const shortWarnings = warn.mock.calls.filter((c) => /shorter than the required/.test(String(c[0])));
      expect(shortWarnings).toHaveLength(2);
    });

    it("warns again when rotated from one published value to another", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", PLACEHOLDER);
      getSessionSecret();
      vi.stubEnv("SESSION_SECRET", "generate-a-secure-random-32-character-secret-key-here");
      getSessionSecret();

      const published = warn.mock.calls.filter((c) => /publishes/.test(String(c[0])));
      expect(published).toHaveLength(2);
    });

    it("warns separately for an unset value and a quotes-only one", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", undefined);
      getSessionSecret();
      vi.stubEnv("SESSION_SECRET", '""');
      getSessionSecret();

      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/SESSION_SECRET is not set/));
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/set to only quote marks/));
    });

    it("still warns that the secret is short after warning that it was unset", () => {
      // warnOnce used to be keyed on the name alone, so the first warning
      // swallowed every later one for the same secret.
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SESSION_SECRET", undefined);
      getSessionSecret();
      vi.stubEnv("SESSION_SECRET", "q7z4");
      getSessionSecret();

      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not set/));
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/shorter than the required 32/));
    });

    it("surfaces the warning for each weak secret once, at startup", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("FEATURE_SECRET", undefined);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      assertSecretsConfigured(WITH_A_FEATURE_SECRET);
      assertSecretsConfigured(WITH_A_FEATURE_SECRET);

      expect(warn).toHaveBeenCalledTimes(2);
    });
  });
});

/**
 * `.env.example` is the file an operator copies into a real environment.
 *
 * `resolveSecret` recognises an unchanged copy by comparing the value against
 * its own `DEV_SECRET_DEFAULTS` — that is the entire mechanism, and it works
 * only while the two files publish the same strings. A placeholder unique to
 * `.env.example` (`"replace-me-with-a-random-32-plus-character-secret"`, 49
 * characters, which is what this file used to carry) clears every other rule:
 * it is set, it is not the dev default, and it is longer than the minimum. It
 * boots green in production while looking obviously fake to a human.
 *
 * These tests pin the two lists together so that hole cannot reopen.
 */
describe(".env.example authentication secrets", () => {
  const documented: Record<string, string> = {};

  {
    const raw = readFileSync(resolve(__dirname, "../../.env.example"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      if (line.trimStart().startsWith("#")) continue;
      const match = /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
      if (match) documented[match[1]] = match[2];
    }
  }

  // Each with the app's own accessor, so the "refuses ... in production" check below runs
  // the policy the app runs rather than a second copy of it.
  const SECRETS = [
    ["SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET, getSessionSecret],
    ["BETTER_AUTH_SECRET", DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET, getBetterAuthSecret],
  ] as const;

  beforeEach(() => {
    resetSecretWarnings();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(SECRETS)("documents %s as the development default, not a novel placeholder", (name, devDefault) => {
    expect(documented[name]).toBe(devDefault);
  });

  it.each(SECRETS)("refuses the documented %s in production", (name, _devDefault, accessor) => {
    expect(documented[name], `${name} is not documented in .env.example`).toBeDefined();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(name, documented[name]);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => accessor()).toThrow(SecretConfigurationError);
  });

  // Both secrets are gone (#322, and the legacy admin cookie on 2026-12-23); an
  // operator copying this file must not be told to set a variable nothing reads.
  it.each(["STAFF_INVITE_SECRET", "ADMIN_SECRET_KEY"])("no longer documents %s", (name) => {
    expect(documented).not.toHaveProperty(name);
  });

  it("names EMAIL_FROM rather than the unread SENDER_EMAIL", () => {
    // src/lib/email.ts and src/actions/settings.ts both read EMAIL_FROM. An
    // operator who sets the documented name instead leaves the From-address on
    // Resend's shared sandbox sender, which does not deliver to arbitrary
    // recipients — a silent failure with no error anywhere.
    expect(documented).toHaveProperty("EMAIL_FROM");
    expect(documented).not.toHaveProperty("SENDER_EMAIL");
  });
});

/**
 * `.env.example` is not the only file an operator copies a secret out of.
 *
 * The block above pins `.env.example` to `DEV_SECRET_DEFAULTS`. That closed one
 * of three copies. `docs/runbooks/OPERATIONAL_RUNBOOK.md` published
 * `SESSION_SECRET` as `"hope-for-strays-dev-secure-session-secret-key-32-chars-min"`
 * in a column headed "Default / Example", and
 * `docs/runbooks/RUNBOOK_PRODUCTION_MEDIA_STORAGE.md` published two more inside
 * an ```env block under "Verify Production Authentication & Security Variables".
 * All three were set, none was a `DEV_SECRET_DEFAULTS` entry, and all three
 * cleared their minimum length — so all three booted green in production while
 * signing session cookies with a value committed to this repository.
 *
 * AGENTS.md: "once two copies have diverged, that is the defect, fix both."
 * A guard that reads one file cannot see that, so this one reads every file an
 * operator is told to copy from, and asserts the real policy — `resolveSecret`
 * itself must refuse each published value under `NODE_ENV=production`.
 */
describe("no operator-facing file publishes a secret production accepts", () => {
  // The app's own accessors, not a copy of their options, so this guard tests
  // exactly what production accepts; what the scan reads is set out in `collect`.
  const GUARDED = {
    SESSION_SECRET: getSessionSecret,
    BETTER_AUTH_SECRET: getBetterAuthSecret,
  } as const;
  type GuardedName = keyof typeof GUARDED;
  const NAMES = Object.keys(GUARDED) as GuardedName[];

  const REPO_ROOT = resolve(__dirname, "../..");
  const RUNBOOKS = "docs/runbooks";

  /**
   * Discovered, not listed: a runbook added next week is copied from just as
   * readily as one added last month, and a hardcoded list would not cover it.
   */
  const OPERATOR_FILES = [
    ".env.example",
    "docs/setup.md",
    ...readdirSync(resolve(REPO_ROOT, RUNBOOKS))
      .filter((f) => f.endsWith(".md"))
      .map((f) => `${RUNBOOKS}/${f}`),
  ];

  /**
   * A backticked or quoted token that is plainly prose, a path, or another
   * variable's name — not a value anyone would paste into an environment.
   * Without this the scan reports `assertSecretsConfigured()` as a 25-character
   * `SESSION_SECRET`, which is noise, and noise is what gets a guard deleted.
   */
  function looksLikeCode(value: string): boolean {
    return (
      /[\s()]/.test(value) ||
      /^[A-Z][A-Z0-9_]*$/.test(value) ||
      value.includes("/") ||
      /\.(ts|tsx|mjs|js|json|md|env)$/.test(value) ||
      /^[A-Z][A-Za-z]+Error$/.test(value) ||
      // Placeholders an operator replaces, not values: <your-code>, ..., $VAR,
      // ${VAR}, $(command), and a shell comment ("# ..."). Narrow on purpose: a
      // real value may start with # or $ (#hope42), and that must still be checked.
      /^(<.*>|\.{3,}|\$[A-Z_][A-Z0-9_]*|\$\{[^}]+\}|\$\(.*|#)$/.test(value)
    );
  }

  const QUOTED_8_PLUS = /[`"']([^`"']{8,})[`"']/g;
  /** `NAME=value` with no quotes, as in an env block in a runbook. */
  // A single `=` only: `===` and `=>` in a code sample are not assignments.
  const UNQUOTED_ASSIGNMENT = /\b([A-Z][A-Z0-9_]*)\s*=(?![=>])\s*([^\s"'`]+)/g;
  /** `NAME="value"` or `export NAME='value'`: an assignment, so read at any length. */
  const QUOTED_ASSIGNMENT = /\b([A-Z][A-Z0-9_]*)\s*=(?![=>])\s*(["'`])([^"'`]+)\2/g;

  type Published = { file: string; line: number; name: GuardedName; value: string };

  function collect(): Published[] {
    const out: Published[] = [];
    for (const file of OPERATOR_FILES) {
      const raw = readFileSync(resolve(REPO_ROOT, file), "utf8");
      raw.split(/\r?\n/).forEach((line, index) => {
        if (line.includes("ENC[")) return; // SOPS ciphertext, not a value
        const named = NAMES.filter((n) => line.includes(n));
        if (named.length !== 1) return; // a line listing several names states no value
        const name = named[0];
        // An assignment (`NAME=value`, quoted or not) is always a value, so it is
        // read at any length. A quoted token elsewhere may be prose ("strong",
        // "none"), so it is read only at 8+ characters. Both secrets have a
        // minimum of 32, so a shorter quoted value is refused anyway.
        const values = [
          ...[...line.matchAll(QUOTED_8_PLUS)].map((m) => m[1]),
          ...[...line.matchAll(UNQUOTED_ASSIGNMENT)].filter((m) => m[1] === name).map((m) => m[2]),
          ...[...line.matchAll(QUOTED_ASSIGNMENT)].filter((m) => m[1] === name).map((m) => m[3]),
        ];
        // A quoted assignment is matched by both quoted patterns; check it once.
        for (const value of new Set(values)) {
          if (value === name || (NAMES as string[]).includes(value)) continue;
          if (looksLikeCode(value)) continue;
          out.push({ file, line: index + 1, name, value });
        }
      });
    }
    return out;
  }

  const published = collect();

  beforeEach(() => {
    resetSecretWarnings();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("finds the published values it is supposed to be checking", () => {
    // Without this, a scan that silently matches nothing is indistinguishable
    // from a repository with nothing to find, and every assertion below passes
    // vacuously. Each secret has one in each of these files; naming the files, not
    // counting values, so a new runbook does not fail this.
    const files = [
      ".env.example",
      `${RUNBOOKS}/OPERATIONAL_RUNBOOK.md`,
      `${RUNBOOKS}/RUNBOOK_PRODUCTION_MEDIA_STORAGE.md`,
    ];
    expect(published.map((p) => `${p.name} in ${p.file}`)).toEqual(
      expect.arrayContaining(NAMES.flatMap((name) => files.map((file) => `${name} in ${file}`)))
    );
  });

  it.each(published.map((p) => [`${p.file}:${p.line} ${p.name}`, p] as const))(
    "%s is refused by its accessor under NODE_ENV=production",
    (_label, entry) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv(entry.name, entry.value);

      vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(() => GUARDED[entry.name]()).toThrow(SecretConfigurationError);
    }
  );
});
