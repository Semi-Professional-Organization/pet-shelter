/**
 * Single resolution point for authentication secrets.
 *
 * No other module reads `process.env` for a secret: every consumer goes through
 * `resolveSecret` (or one of the named accessors below) so that one policy —
 * documented in `docs/tasks/TARGET_SECRET_HARDENING.md` §2 — applies everywhere.
 *
 * Policy, keyed on `NODE_ENV`:
 *
 * | Environment              | Missing / weak / known-default secret                      |
 * |--------------------------|------------------------------------------------------------|
 * | `production`             | throw — refuse the secret rather than serve forgeries.      |
 * |                          | `SESSION_SECRET` also stops the boot (see `BOOT_CHECKS`)    |
 * | `development` / `test`   | warn once per reason; an unset secret falls back to a dev   |
 * |                          | default, any other weak value is used as configured         |
 *
 * "Weak" covers four cases: unset (or nothing but whitespace, quote marks, the
 * backtick and invisible format characters), *equal
 * to the documented development default*, with or without surrounding quotes
 * (which catches an `.env.example` value copied verbatim into a real deploy),
 * equal to a value listed in `published`, and shorter than `minLength`.
 *
 * This module imports nothing from the project except `@/lib/stateResets`,
 * which imports nothing (layer L-B5): it sits below the rest of
 * `src/lib/security/` and must stay importable from any layer, server or
 * client-adjacent, without dragging dependencies in.
 */

import { registerStateReset } from "@/lib/stateResets";

/** Raised when a secret cannot be resolved safely in production. */
export class SecretConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretConfigurationError";
  }
}

export interface ResolveSecretOptions {
  /**
   * The value used in development and test when the variable is unset. It is
   * also a *rejected* value in production — publishing it here is what lets
   * `resolveSecret` recognise an unchanged copy-paste deploy.
   */
  devDefault: string;
  /** Minimum acceptable length for a configured value. Defaults to 16. */
  minLength?: number;
  /**
   * Values this repository has published, refused in production whatever their
   * length, exactly in letter case, with or without outer quotes.
   */
  published?: readonly string[];
}

/**
 * Development fallbacks. These are intentionally long, self-describing, and
 * useless as credentials: any deploy still carrying one is refused (see
 * `BOOT_CHECKS` for which refusals stop the boot).
 */
export const DEV_SECRET_DEFAULTS = {
  SESSION_SECRET: "dev-only-insecure-session-secret-change-me-before-deploy",
  BETTER_AUTH_SECRET: "dev-only-insecure-better-auth-secret-change-me-before-deploy",
} as const;

/**
 * Values this repository published for a secret in the past: placeholders
 * from earlier versions of `.env.example`, and the hardcoded fallbacks the source
 * used before `3b43293` (still printed in `docs/tasks/TARGET_SECRET_HARDENING.md`).
 * Still in git history, so still public: production must not use one.
 *
 * That holds for the two secrets that no longer exist, `STAFF_INVITE_SECRET` (#322)
 * and `ADMIN_SECRET_KEY` (2026-12-23): their values stay listed, because pasting
 * one into a remaining secret's slot was refused before the removal.
 */
const PUBLISHED_PLACEHOLDERS: readonly string[] = [
  "replace-me-with-a-random-32-plus-character-secret",
  "generate-a-secure-random-32-character-secret-key-here",
  "replace-me-with-a-random-admin-secret-key",
  "generate-a-secure-admin-secret-key-here",
  "dev-only-insecure-admin-secret-key-change-me",
  "replace-me-with-a-random-staff-invite-code",
  "dev-only-insecure-staff-invite-code-change-me",
  "hope-for-strays-secret-key-32-chars-long-secure-salt!",
  "hope_shelter_admin_secret_key_2026",
];

/**
 * Every documented development default and every published placeholder. Passed as
 * `published` by each accessor, so another secret's default, or an old
 * placeholder, is refused, not just a secret's own current default.
 */
const PUBLISHED_DEFAULTS: readonly string[] = [
  ...Object.values(DEV_SECRET_DEFAULTS),
  ...PUBLISHED_PLACEHOLDERS,
];

/** Minimum length for `SESSION_SECRET`, an HMAC key and the source of the field encryption key. */
const SESSION_SECRET_MIN_LENGTH = 32;

/** Better Auth's own recommended minimum. The library only warns below it. */
const BETTER_AUTH_SECRET_MIN_LENGTH = 32;

const warnedSecrets = new Set<string>();

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Why a configured value is unacceptable. */
type Weakness = { kind: "unset" | "dev-default" | "published" | "short"; description: string };

/**
 * Characters a pasted value can carry at its edges without meaning them, as
 * Unicode properties rather than a list. `Quotation_Mark` is Unicode's own set of
 * every quotation mark: straight, curly, German low quotes, guillemets, CJK
 * corners, fullwidth. `Cf` is the invisible format characters (zero-width
 * spaces, word joiner, BOM). The backtick and whitespace are added by hand.
 *
 * Two lists were tried first. One named characters; the other used the
 * punctuation categories, which also took in every bracket and still missed the
 * fullwidth quotes. Each was caught by review.
 */
const EDGE_CLASS = String.raw`[\p{Quotation_Mark}\p{Cf}` + "`" + String.raw`\s]`;
const IS_EDGE = new RegExp(`^${EDGE_CLASS}$`, "u");

/**
 * The value with its edge characters removed, by scanning inward from each end
 * one code point at a time. Linear by construction. A regex `X+$` is not: it is
 * retried at every position of a long interior run, which took 80 seconds on a
 * 200,000-character value in testing.
 */
function stripEdges(value: string): string {
  const chars = [...value];
  let start = 0;
  let end = chars.length;
  while (start < end && IS_EDGE.test(chars[start])) start++;
  while (end > start && IS_EDGE.test(chars[end - 1])) end--;
  return chars.slice(start, end).join("");
}

/**
 * The one reading of a configured value, used for every secret so its quote
 * rules cannot drift apart.
 *
 * - `value` is what the app uses: the setting trimmed, and otherwise exact,
 *   quotes included. A value of nothing but quote marks and spaces (`""`, `"`,
 *   `" "`) is what someone types into a dashboard meaning "empty", so it reads as
 *   `""` (unset). No real secret is only quote marks.
 * - `unwrapped` has its edge characters removed (see `EDGE_CLASS`: quote marks,
 *   the backtick, invisible format characters and whitespace), paired or not.
 *   It is used only to *recognise* a published value pasted with quotes
 *   (`"<default>"`, `""<default>""`, `"<default>`), never as the value, so an
 *   accepted secret is never altered.
 */
function readConfigured(raw: string): { value: string; unwrapped: string } {
  const trimmed = raw.trim();
  const unwrapped = stripEdges(trimmed);
  if (unwrapped === "") return { value: "", unwrapped: "" };
  return { value: trimmed, unwrapped };
}

/**
 * Describes why a configured value is unacceptable, or `null` when it is fine.
 * The description never includes the value itself — these strings reach logs.
 */
function describeWeakness(
  value: string,
  unwrapped: string,
  devDefault: string,
  minLength: number,
  published: readonly string[] = []
): Weakness | null {
  if (value.length === 0) return { kind: "unset", description: "not set" };
  // Exact in case, as it always was: matching case variants too would be a new
  // way to refuse a secret (and, for SESSION_SECRET, the boot). But also with its outer quotes
  // removed, because `.env.example` publishes the default *inside* quotes, and
  // pasting that line's value verbatim left a session key that anyone
  // can read in this repository. Refusing that value is the point of the check.
  if (unwrapped === devDefault) {
    return { kind: "dev-default", description: "still set to the documented development default" };
  }
  // Both forms, as set and with its edge characters removed: a published value
  // that itself ended in a quote mark would otherwise never match. Exact in
  // letter case, for the same reason as above: a case variant of a secret must not
  // become a new way to refuse it.
  const targets = [value, unwrapped];
  if (published.some((p) => targets.includes(p))) {
    return { kind: "published", description: "set to a value this repository publishes" };
  }
  // Measured on the value as set, as before this policy changed. Measuring it
  // without its edge characters was tried and reverted: a genuinely random key
  // that happens to start or end with a quote mark then fell below its minimum
  // and refused the boot, and padding in the middle still counted anyway. A
  // length check cannot measure entropy; padding a key is an operator mistake.
  if (value.length < minLength) {
    return { kind: "short", description: `shorter than the required ${minLength} characters` };
  }
  return null;
}

/** Once per secret *and* reason, so an earlier warning cannot swallow a later, different one. */
function warnOnce(key: string, message: string): void {
  if (warnedSecrets.has(key)) return;
  warnedSecrets.add(key);
  console.warn(message);
}

/**
 * Resolves a secret from the environment under the policy described above.
 *
 * @throws {SecretConfigurationError} in production when the value is missing,
 * equal to the documented development default, equal to a `published` value,
 * or shorter than `minLength`.
 */
export function resolveSecret(name: string, opts: ResolveSecretOptions): string {
  const minLength = opts.minLength ?? 16;
  // Exact apart from trimming and the quotes-only rule. Stripping quotes from an
  // accepted value was tried on 2026-10-17 and reverted, because it changed the
  // value every existing caller had to send.
  const raw = process.env[name] ?? "";
  const { value, unwrapped } = readConfigured(raw);
  const described = describeWeakness(value, unwrapped, opts.devDefault, minLength, opts.published);
  // A value that is present but only quote marks, spaces or invisible characters
  // reads as unset, but saying "not set" would send an operator looking for a
  // missing variable that their dashboard plainly shows. Say what is there.
  const weakness =
    described?.kind === "unset" && raw.trim() !== ""
      ? { ...described, description: "set to only quote marks, spaces or invisible characters" }
      : described;

  if (!weakness) {
    // A value accepted *with* edge characters (see `stripEdges`): they are part
    // of it, so anyone who re-enters it without them has a different secret, with
    // nothing to say why. Say so here, without the value, for every secret.
    if (unwrapped !== value) {
      warnOnce(
        // Keyed on the length too, so a rotation to another quoted value warns again.
        `${name}:quoted:${value.length}`,
        `[security/secrets] ${name} starts or ends with a quote mark or an invisible ` +
          `character, which is part of the value: anyone entering it must include it ` +
          `too. Check whether it was meant to be; a random key may legitimately end ` +
          `in one, and changing it breaks everything the old value signed or encrypted.`
      );
    }
    return value;
  }

  if (isProduction()) {
    throw new SecretConfigurationError(
      `${name} is ${weakness.description}. Set a unique, high-entropy ${name} ` +
        `(at least ${minLength} characters) in the production environment. See .env.example.`
    );
  }

  // Only an unset value is replaced with the fallback; anything else is used as
  // configured, so say which, rather than claim a fallback that is not in use.
  const used =
    weakness.kind === "unset" ? "using an insecure development fallback" : "using it as configured";
  warnOnce(
    // Keyed on the length, like the other warnings, so a rotation warns again.
    // On the description, not the kind: "not set" and "only quote marks" share
    // the kind and the length, but are different things to tell an operator.
    `${name}:${weakness.description}:${value.length}`,
    `[security/secrets] ${name} is ${weakness.description}; ${used}. ` +
      `This configuration is refused with NODE_ENV=production.`
  );

  return value.length === 0 ? opts.devDefault : value;
}

/** HMAC key for sponsor sessions, notification links and shared rate limits, and the AES field key. */
export function getSessionSecret(): string {
  return resolveSecret("SESSION_SECRET", {
    devDefault: DEV_SECRET_DEFAULTS.SESSION_SECRET,
    minLength: SESSION_SECRET_MIN_LENGTH,
    published: PUBLISHED_DEFAULTS,
  });
}

/** Signs the staff session cookie (`src/lib/server/auth.ts`). Changing it signs every member out. */
export function getBetterAuthSecret(): string {
  return resolveSecret("BETTER_AUTH_SECRET", {
    devDefault: DEV_SECRET_DEFAULTS.BETTER_AUTH_SECRET,
    minLength: BETTER_AUTH_SECRET_MIN_LENGTH,
    published: PUBLISHED_DEFAULTS,
  });
}

/** One secret checked at boot. */
interface BootCheck {
  name: string;
  accessor: () => string;
  /**
   * What a bad value switches off, for a secret that gates one feature: it is
   * logged and the boot goes ahead. Left out, a bad value stops the boot.
   */
  disables?: string;
}

/**
 * The secrets checked at boot.
 *
 * `SESSION_SECRET` is fatal: it signs sponsor sessions and notification links and
 * keys field encryption, so `crypto.ts` resolves it at module load. A secret that
 * gates one feature takes a `disables` instead: failing the boot for one of those
 * took every public page down
 * (`tasks/decisions/2026-10-27-only-the-session-secret-can-stop-the-boot.md`).
 *
 * `STAFF_INVITE_SECRET` (#322) and `ADMIN_SECRET_KEY` (2026-12-23) used to be
 * entries. Nothing reads either now, so a deployment that still sets one is
 * unaffected.
 */
const BOOT_CHECKS: readonly BootCheck[] = [
  { name: "SESSION_SECRET", accessor: getSessionSecret },
  { name: "BETTER_AUTH_SECRET", accessor: getBetterAuthSecret, disables: "staff sign-in" },
];

/**
 * Validates every authentication secret in one pass, for the startup hook.
 *
 * A feature's secret is read lazily, per request, so without this a production
 * deploy missing it would boot silently and fail on the first use instead —
 * the "runtime check per call" failure mode that `TARGET_SECRET_HARDENING.md`
 * §2 rejects, because it surfaces when nobody is watching. This keeps it loud
 * at boot: it is logged with `console.error`, naming the feature it disables.
 *
 * Reports *every* misconfigured secret at once so a single deploy cycle fixes
 * them all, rather than revealing them one restart at a time.
 *
 * @param checks the app's own list. Only a test passes another.
 * @throws {SecretConfigurationError} in production when a secret with no
 * `disables` is unsafe. The message lists the other unsafe secrets too.
 */
export function assertSecretsConfigured(checks: readonly BootCheck[] = BOOT_CHECKS): void {
  const failures: string[] = [];
  const disabled: string[] = [];
  const fatal: string[] = [];

  for (const check of checks) {
    try {
      check.accessor();
    } catch (error) {
      if (!(error instanceof SecretConfigurationError)) throw error;
      failures.push(error.message);
      if (check.disables) {
        disabled.push(`${error.message} Until it is fixed, ${check.disables} is disabled.`);
      } else {
        fatal.push(check.name);
      }
    }
  }

  if (fatal.length === 0) {
    // Only once the boot is known to go ahead, so "serving" is never said of a refused boot.
    for (const line of disabled) {
      console.error(`[security/secrets] ${line} The rest of the site is serving.`);
    }
    return;
  }

  throw new SecretConfigurationError(
    `Refusing to start: ${fatal.join(", ")} unsafe for production. ` +
      `${failures.length} authentication secret(s) need fixing:\n` +
      failures.map((failure) => `  - ${failure}`).join("\n")
  );
}

/**
 * Clears the "warned once" bookkeeping. Test-only:
 * production code has no reason to make a secret warn twice.
 */
export function resetSecretWarnings(): void {
  warnedSecrets.clear();
}

registerStateReset("secretWarnings", resetSecretWarnings);
