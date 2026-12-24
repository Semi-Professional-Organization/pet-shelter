import { beforeEach, describe, vi } from "vitest";

/** Each stub is undone between tests, so call these in `beforeEach` or the test, not at file scope. */
export function enableSponsorship(): void {
  vi.stubEnv("SPONSORSHIP_ENABLED", "true");
}

export function disableSponsorship(): void {
  vi.stubEnv("SPONSORSHIP_ENABLED", "false");
}

export function describeWithSponsorship(name: string, fn: (enabled: boolean) => void): void {
  for (const enabled of [true, false]) {
    describe(`${name} (sponsorship ${enabled ? "on" : "off"})`, () => {
      beforeEach(() => (enabled ? enableSponsorship() : disableSponsorship()));
      fn(enabled);
    });
  }
}
