import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEV_SECRET_DEFAULTS,
  SecretConfigurationError,
  getAdminSecretKey,
  getSessionSecret,
  resetSecretWarnings,
  assertSecretsConfigured,
  resolveSecret,
} from "@/lib/security/secrets";

const DEV_DEFAULT = "dev-only-insecure-test-secret-change-me";

/** Each secret's accessor by name, for policy tests that run over both. */
const ACCESSORS: Record<string, () => string> = {
  SESSION_SECRET: getSessionSecret,
  ADMIN_SECRET_KEY: getAdminSecretKey,
};
const STRONG = "9f2c1d7a4b8e6035aa17cc93de40b52f7168e0d4";
/**
 * A placeholder an older `.env.example` published for the admin key: 41
 * characters, so it clears the length minimum and only the published list
 * refuses it. The generic quote and rotation cases below use it.
 */
const ADMIN_PLACEHOLDER = "replace-me-with-a-random-admin-secret-key";
/** `STAFF_INVITE_SECRET`'s development default, published before #322 removed it. */
const RETIRED_INVITE_DEFAULT = "dev-only-insecure-staff-invite-code-change-me";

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

    it("returns a strong value unchanged", () => {
      vi.stubEnv("TEST_SECRET", STRONG);

      expect(resolveSecret("TEST_SECRET", { devDefault: DEV_DEFAULT, minLength: 32 })).toBe(STRONG);
    });

    it("returns a strong SESSION_SECRET unchanged", () => {
      vi.stubEnv("SESSION_SECRET", STRONG);

      expect(getSessionSecret()).toBe(STRONG);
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
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);

      expect(getAdminSecretKey()).toBe(DEV_SECRET_DEFAULTS.ADMIN_SECRET_KEY);
    });
  });

  describe("named secret accessors", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    it("reads the environment on every call rather than caching at import time", () => {
      vi.stubEnv("ADMIN_SECRET_KEY", "first-admin-secret-key-value");
      expect(getAdminSecretKey()).toBe("first-admin-secret-key-value");

      vi.stubEnv("ADMIN_SECRET_KEY", "second-admin-secret-key-value");
      expect(getAdminSecretKey()).toBe("second-admin-secret-key-value");
    });

    it("trims surrounding whitespace from configured values", () => {
      vi.stubEnv("ADMIN_SECRET_KEY", "  padded-admin-secret-key  ");
      expect(getAdminSecretKey()).toBe("padded-admin-secret-key");
    });

    it("exposes development defaults that are clearly labelled as insecure", () => {
      for (const value of Object.values(DEV_SECRET_DEFAULTS)) {
        expect(value).toMatch(/dev-only-insecure/);
      }
      // The HMAC key must satisfy its own minimum length even in development.
      expect(DEV_SECRET_DEFAULTS.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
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
  const STRONG_ADMIN = "7d3e1a95c4820bf6e73a1d05c9284fbe";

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

    it("passes when both secrets are strong", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      // Nothing disabled: a wrongly refused strong key would log here, not throw.
      expect(error).not.toHaveBeenCalled();
    });

    // #322 removed staff sign-up by invite code. A deployment that still sets the
    // old variable, as production does until an operator deletes it, must boot
    // exactly as one that does not: nothing reads it, and nothing logs it.
    it("ignores a leftover STAFF_INVITE_SECRET, whatever its value", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv("STAFF_INVITE_SECRET", "HOPE2026");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    // Only the session secret may stop the boot
    // (tasks/decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md).
    // A weak admin key used to return HTTP 500 on every public page.
    it.each([
      ["ADMIN_SECRET_KEY", "the legacy admin_session cookie"],
    ])("boots with %s unset, and logs which feature it disables", (name, feature) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv(name, undefined);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${name} is not set.*${feature} is disabled`)));
      // The accessor still refuses on every call: the feature stays off.
      expect(() => ACCESSORS[name]()).toThrow(SecretConfigurationError);
    });

    it("boots with the admin key weak, and never logs its value", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", "jkmpq2");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      const logged = error.mock.calls.flat().join(" ");
      expect(logged).toMatch(/ADMIN_SECRET_KEY/);
      expect(logged).not.toMatch(/jkmpq2/);
    });

    it("does not say the site is serving when the session secret refuses the boot", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).toThrow(/2 authentication secret\(s\)/);
      expect(error).not.toHaveBeenCalled();
    });

    it("names only the fatal secret as the reason the boot is refused", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);

      expect(() => assertSecretsConfigured()).toThrow(/^Refusing to start: SESSION_SECRET unsafe for production\. 2 /);
    });

    it("still refuses to boot when only the session secret is unsafe", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);

      expect(() => assertSecretsConfigured()).toThrow(SecretConfigurationError);
      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET is not set/);
    });

    // One deploy cycle should be enough to fix every problem.
    it("reports every misconfigured secret at once, not just the first", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);

      let message = "";
      try {
        assertSecretsConfigured();
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/SESSION_SECRET/);
      expect(message).toMatch(/ADMIN_SECRET_KEY/);
      expect(message).toMatch(/2 authentication secret\(s\)/);
    });

    it("rejects a dev default copied verbatim into production", () => {
      vi.stubEnv("SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);

      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET/);
    });

    it("never puts a secret value into the failure message", () => {
      // Distinctive values that cannot collide with the message's own wording.
      vi.stubEnv("SESSION_SECRET", "zqxvw1");
      vi.stubEnv("ADMIN_SECRET_KEY", "jkmpq2");

      let message = "";
      try {
        assertSecretsConfigured();
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/ADMIN_SECRET_KEY is shorter than the required 16/);
      expect(message).not.toMatch(/zqxvw1/);
      expect(message).not.toMatch(/jkmpq2/);
    });

    // Matching case variants of a dev default would be a new boot refusal for
    // every secret, the outage this policy change removes; it stays exact.
    it("still boots a session secret that is only a case variant of its dev default", () => {
      vi.stubEnv("SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET.toUpperCase());
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);

      expect(() => assertSecretsConfigured()).not.toThrow();
    });

    // The published list is matched exactly in letter case for a key, for the
    // same reason: a case variant must not become a new way to refuse it.
    it("accepts an admin key that is only a case variant of a published placeholder", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", ADMIN_PLACEHOLDER.toUpperCase());

      expect(getAdminSecretKey()).toBe(ADMIN_PLACEHOLDER.toUpperCase());
    });

    // What someone enters in a hosting dashboard meaning "empty". No real key
    // is only quote marks, so reading these as unset changes no key.
    it.each(['""', "''", '"', '" "', "``"])("treats an admin key of only quote marks (%s) as unset", (key) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", key);

      expect(() => getAdminSecretKey()).toThrow(/ADMIN_SECRET_KEY is set to only quote marks/);
    });

    it.each([
      `"${ADMIN_PLACEHOLDER}"`,
      `'${ADMIN_PLACEHOLDER}'`,
      `""${ADMIN_PLACEHOLDER}""`,
      `"'${ADMIN_PLACEHOLDER}'"`,
      `"${ADMIN_PLACEHOLDER}`,
      `${ADMIN_PLACEHOLDER}'`,
    ])("refuses a published value wrapped in quotes (%s)", (key) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", key);

      expect(() => getAdminSecretKey()).toThrow(/publishes/);
    });

    // The same reading for every secret, so one mistake gets one diagnosis.
    // `.env.example` publishes each default inside quotes; pasting that value
    // verbatim used to boot production on a key anyone can read here.
    it.each([
      ["SESSION_SECRET", DEV_SECRET_DEFAULTS.SESSION_SECRET],
      ["ADMIN_SECRET_KEY", DEV_SECRET_DEFAULTS.ADMIN_SECRET_KEY],
    ])("refuses %s set to its dev default with the quotes left on", (name, devDefault) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv(name, `"${devDefault}"`);

      expect(() => ACCESSORS[name]()).toThrow(new RegExp(`${name} is (still set to the documented|set to a value)`));
    });

    // The wrong `.env.example` line pasted into the wrong slot.
    it.each([
      ["SESSION_SECRET", DEV_SECRET_DEFAULTS.ADMIN_SECRET_KEY],
      ["ADMIN_SECRET_KEY", DEV_SECRET_DEFAULTS.SESSION_SECRET],
    ])("refuses %s set to another secret's dev default", (name, otherDefault) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv(name, otherDefault);

      expect(() => ACCESSORS[name]()).toThrow(new RegExp(`${name} is set to a value this repository publishes`));
    });

    // Characters pasted from Word, Notion or a rendered page.
    const LDQ = String.fromCharCode(0x201c);
    const RDQ = String.fromCharCode(0x201d);
    const ZWSP = String.fromCharCode(0x200b);

    it("refuses a published value in curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", `${LDQ}${ADMIN_PLACEHOLDER}${RDQ}`);

      expect(() => getAdminSecretKey()).toThrow(/publishes/);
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
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", `${open}${ADMIN_PLACEHOLDER}${close}`);

      expect(() => getAdminSecretKey()).toThrow(/publishes/);
    });

    // Brackets are not quote marks: a bracketed key is a key, not unset, and
    // draws no "quote mark" warning.
    it.each(["[7d3e1a95c4820bf6]", "(7d3e1a95c4820bf6)"])("accepts a bracketed key as is, without a quote warning (%s)", (key) => {
      vi.stubEnv("ADMIN_SECRET_KEY", key);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(getAdminSecretKey()).toBe(key);
      expect(warn).not.toHaveBeenCalledWith(expect.stringMatching(/quote mark/));
    });

    it.each(["7d3e1a95-c482_0bf6", "7d3e(1a95)c4820bf6", "7d3e1a95c4820b'f6"])("keeps an accepted key's interior punctuation (%s)", (key) => {
      vi.stubEnv("ADMIN_SECRET_KEY", key);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(getAdminSecretKey()).toBe(key);
    });

    it("refuses a session dev default in curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", `${LDQ}${DEV_SECRET_DEFAULTS.SESSION_SECRET}${RDQ}`);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);

      expect(() => assertSecretsConfigured()).toThrow(/SESSION_SECRET is still set to the documented/);
    });

    it.each([
      ["curly quotes", `${LDQ}${RDQ}`],
      ["a zero-width space", ZWSP],
    ])("treats an admin key of only %s as unset", (_label, key) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", key);

      expect(() => getAdminSecretKey()).toThrow(/ADMIN_SECRET_KEY is set to only quote marks/);
    });

    it("warns, without the value, that an accepted admin key keeps curly quotes", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", `${String.fromCharCode(0x201c)}${STRONG_ADMIN}${String.fromCharCode(0x201d)}`);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/ADMIN_SECRET_KEY starts or ends with a quote mark/));
      expect(warn.mock.calls.flat().join(" ")).not.toContain(STRONG_ADMIN);
    });

    // An interior run of edge characters must not make stripping quadratic. The
    // linear scan takes about 7 ms here; the quadratic regex it replaced took 80 s.
    // The bound is far above the first and far below the second, so a slow CI
    // runner cannot make it flaky.
    it("reads a value with a long interior run of spaces in linear time", () => {
      vi.stubEnv("ADMIN_SECRET_KEY", "a" + " ".repeat(200_000) + "b");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const started = performance.now();

      getAdminSecretKey();
      expect(performance.now() - started).toBeLessThan(4000);
    });

    it("reads an accepted key exactly, quotes included", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", `"${STRONG_ADMIN}"`);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
      expect(getAdminSecretKey()).toBe(`"${STRONG_ADMIN}"`);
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

    // Placeholders earlier versions of .env.example published; still in git history.
    // The last three rows are the removed STAFF_INVITE_SECRET's placeholder and dev
    // default (#322): still public, so still refused in either remaining slot.
    it.each([
      ["SESSION_SECRET", "replace-me-with-a-random-32-plus-character-secret"],
      ["SESSION_SECRET", "generate-a-secure-random-32-character-secret-key-here"],
      ["ADMIN_SECRET_KEY", "replace-me-with-a-random-admin-secret-key"],
      ["ADMIN_SECRET_KEY", "generate-a-secure-admin-secret-key-here"],
      ["ADMIN_SECRET_KEY", "replace-me-with-a-random-staff-invite-code"],
      ["SESSION_SECRET", RETIRED_INVITE_DEFAULT],
      ["ADMIN_SECRET_KEY", RETIRED_INVITE_DEFAULT],
    ])("refuses %s set to the old placeholder %s", (name, placeholder) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv(name, placeholder);

      expect(() => ACCESSORS[name]()).toThrow(new RegExp(`${name} is set to a value this repository publishes`));
    });

    // Hardcoded fallbacks the source used before 3b43293; still in git history.
    it.each([
      ["SESSION_SECRET", "hope-for-strays-secret-key-32-chars-long-secure-salt!"],
      ["ADMIN_SECRET_KEY", "hope_shelter_admin_secret_key_2026"],
    ])("refuses %s set to its former hardcoded fallback", (name, fallback) => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", STRONG_ADMIN);
      vi.stubEnv(name, fallback);

      expect(() => ACCESSORS[name]()).toThrow(new RegExp(`${name} is set to a value this repository publishes`));
    });

    // Length is measured on the value as set. Measuring it without edge
    // characters refused a random key that happens to end in a quote mark.
    it("accepts a random admin key that happens to end with a quote mark", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", "7d3e1a95c4820bf'");
      vi.spyOn(console, "warn").mockImplementation(() => {});

      // The accessor, not the boot: a refused admin key no longer throws there.
      expect(getAdminSecretKey()).toBe("7d3e1a95c4820bf'");
    });

    it("keeps the 16-character minimum for the admin key", () => {
      vi.stubEnv("SESSION_SECRET", STRONG_SESSION);
      vi.stubEnv("ADMIN_SECRET_KEY", "short-admin");

      expect(() => getAdminSecretKey()).toThrow(/ADMIN_SECRET_KEY is shorter than the required 16/);
    });
  });

  describe("development", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
    });

    it("does not throw when secrets are unset, so local onboarding still works", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(() => assertSecretsConfigured()).not.toThrow();
    });

    it("falls back to the dev default for a quotes-only value, as the warning says", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", '""');

      expect(getAdminSecretKey()).toBe(DEV_SECRET_DEFAULTS.ADMIN_SECRET_KEY);
    });

    it("says a published value is used as configured, not that a fallback is in use", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", ADMIN_PLACEHOLDER);

      expect(getAdminSecretKey()).toBe(ADMIN_PLACEHOLDER);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/publishes; using it as configured/));
      expect(warn).not.toHaveBeenCalledWith(expect.stringMatching(/fallback/));
    });

    it("warns again when the admin key is rotated to another quoted key", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", '"a-long-quoted-admin-key"');
      getAdminSecretKey();
      vi.stubEnv("ADMIN_SECRET_KEY", '"another-quoted-admin-key-here"');
      getAdminSecretKey();

      const quotedWarnings = warn.mock.calls.filter((c) => /starts or ends with a quote mark/.test(String(c[0])));
      expect(quotedWarnings).toHaveLength(2);
    });

    it("warns again when the admin key is rotated to a different short length", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", "twelve-chars");
      getAdminSecretKey();
      vi.stubEnv("ADMIN_SECRET_KEY", "q7z");
      getAdminSecretKey();

      const shortWarnings = warn.mock.calls.filter((c) => /shorter than the required/.test(String(c[0])));
      expect(shortWarnings).toHaveLength(2);
    });

    it("warns again when rotated from one published value to another", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", ADMIN_PLACEHOLDER);
      getAdminSecretKey();
      vi.stubEnv("ADMIN_SECRET_KEY", "generate-a-secure-admin-secret-key-here");
      getAdminSecretKey();

      const published = warn.mock.calls.filter((c) => /publishes/.test(String(c[0])));
      expect(published).toHaveLength(2);
    });

    it("warns separately for an unset value and a quotes-only one", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);
      getAdminSecretKey();
      vi.stubEnv("ADMIN_SECRET_KEY", '""');
      getAdminSecretKey();

      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/ADMIN_SECRET_KEY is not set/));
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/set to only quote marks/));
    });

    it("still warns that the admin key is short after warning that it was unset", () => {
      // warnOnce used to be keyed on the name alone, so the first warning
      // swallowed every later one for the same secret.
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);
      getAdminSecretKey();
      vi.stubEnv("ADMIN_SECRET_KEY", "q7z4");
      getAdminSecretKey();

      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not set/));
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/shorter than the required 16/));
    });

    it("surfaces the warning for each weak secret once, at startup", () => {
      vi.stubEnv("SESSION_SECRET", undefined);
      vi.stubEnv("ADMIN_SECRET_KEY", undefined);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      assertSecretsConfigured();
      assertSecretsConfigured();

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
    ["ADMIN_SECRET_KEY", DEV_SECRET_DEFAULTS.ADMIN_SECRET_KEY, getAdminSecretKey],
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

  // #322 removed staff sign-up by invite code; an operator copying this file
  // must not be told to set a variable nothing reads.
  it("no longer documents STAFF_INVITE_SECRET", () => {
    expect(documented).not.toHaveProperty("STAFF_INVITE_SECRET");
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
    ADMIN_SECRET_KEY: getAdminSecretKey,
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
   * `ADMIN_SECRET_KEY`, which is noise, and noise is what gets a guard deleted.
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
        // minimum of 16 or more, so a shorter quoted value is refused anyway.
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
    // vacuously. Seven as of 2026-09-04, six real values once #322 removed
    // STAFF_INVITE_SECRET's lines; asserting a floor, not a count, so a new
    // runbook does not fail this.
    expect(OPERATOR_FILES.length).toBeGreaterThanOrEqual(3);
    expect(published.length).toBeGreaterThanOrEqual(6);
    expect(published.map((p) => p.file)).toContain(".env.example");
    expect(published.map((p) => p.file)).toContain(`${RUNBOOKS}/OPERATIONAL_RUNBOOK.md`);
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
