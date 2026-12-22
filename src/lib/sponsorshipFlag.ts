/**
 * The switch that turns pet sponsorship on or off.
 *
 * Off unless `SPONSORSHIP_ENABLED` is the exact string `"true"`. While off:
 * - the `/sponsors` and `/sponsor/*` pages and `/api/sponsor/pet-media/[petId]` answer 404
 * - the public and sponsor Server Actions refuse every call
 * - every surface hides its sponsorship UI, except the staff queue of pending pledges
 * - photo-update emails are skipped
 *
 * That queue, on /admin/donations, and its reconcile actions keep working, so pledges already in
 * the system can still be settled. Nothing is deleted. See
 * `tasks/decisions/2026-12-22-sponsorship-is-off-behind-a-server-flag.md` for how to turn it back on.
 *
 * Deliberately a server variable, not `NEXT_PUBLIC_*`, which is inlined into the client bundle at
 * build time. Server Components call this and pass the result to client components as a
 * `sponsorshipEnabled` prop. Never import this module from a `"use client"` file: there
 * `process.env.SPONSORSHIP_ENABLED` is always undefined, so it would read as off.
 *
 * Read on every call rather than captured at module load, so `vi.stubEnv` works inside an
 * already-imported module (the same reason `isStrictPersistence` gives).
 */
export function isSponsorshipEnabled(): boolean {
  return process.env.SPONSORSHIP_ENABLED === "true";
}

/** The refusal a guarded sponsorship Server Action returns while the flag is off. */
export const SPONSORSHIP_DISABLED_ERROR = "Sponsorship is not available at the moment.";
