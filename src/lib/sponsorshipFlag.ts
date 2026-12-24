/**
 * Not `NEXT_PUBLIC_*`, which the build inlines. Client components get it as a prop that defaults to
 * off, and in a `"use client"` file this would always read off.
 * Read on every call, so `vi.stubEnv` works after the module is imported.
 */
export function isSponsorshipEnabled(): boolean {
  return process.env.SPONSORSHIP_ENABLED === "true";
}

export const SPONSORSHIP_DISABLED_ERROR = "Sponsorship is not available at the moment.";
