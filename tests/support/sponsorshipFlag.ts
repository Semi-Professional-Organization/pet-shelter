import { beforeEach, describe, vi } from "vitest";

/**
 * Mocks the `SPONSORSHIP_ENABLED` flag read by `src/lib/sponsorshipFlag.ts`.
 *
 * `hermeticEnv.ts` deletes the variable before every file, so sponsorship is off unless a test
 * turns it on. `vitest.config.mts` sets `unstubEnvs`, which undoes each stub between tests, so
 * call these in `beforeEach` (or in the test), not once at file scope.
 */
export function enableSponsorship(): void {
  vi.stubEnv("SPONSORSHIP_ENABLED", "true");
}

export function disableSponsorship(): void {
  vi.stubEnv("SPONSORSHIP_ENABLED", "false");
}

/**
 * Runs `fn` twice, inside `describe` blocks for the flag on and off. Each block stubs the flag
 * before every test. `fn` receives the state it runs under, so its assertions can branch on it.
 */
export function describeWithSponsorship(name: string, fn: (enabled: boolean) => void): void {
  for (const enabled of [true, false]) {
    describe(`${name} (sponsorship ${enabled ? "on" : "off"})`, () => {
      beforeEach(() => (enabled ? enableSponsorship() : disableSponsorship()));
      fn(enabled);
    });
  }
}
