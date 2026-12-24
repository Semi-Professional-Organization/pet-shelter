/**
 * A public form can prove whether its own record was written, but external QR
 * and bank rails are outside that transaction. Failure copy must therefore say
 * what the application knows without claiming that no transfer occurred.
 */
export const DONATION_RECORDING_FAILURE_MESSAGE =
  "We could not record your gift. If you already sent a transfer, contact the shelter with your bank reference before trying again.";

export const SPONSORSHIP_RECORDING_FAILURE_MESSAGE =
  "We could not record your sponsorship, so no pledge was recorded. If you already sent a transfer, contact the shelter with your bank reference before trying again.";

export const DONATION_RECORDING_UNCONFIRMED_MESSAGE =
  "We could not confirm that your gift was recorded. If you already sent a transfer, contact the shelter with your bank reference before trying again.";

export const SPONSORSHIP_RECORDING_UNCONFIRMED_MESSAGE =
  "We could not confirm that a pledge was recorded. If you already sent a transfer, contact the shelter with your bank reference before trying again.";

/**
 * Checkout refused before writing anything because the animal is not one it can take a
 * pledge for. The supporter may already have paid from the QR, so these keep the same
 * bank-reference advice rather than claiming nothing was charged.
 */
export const SPONSORSHIP_ANIMAL_NOT_FOUND_MESSAGE =
  "We could not find that animal, so no pledge was recorded. Please choose one from the sponsorship page. If you already sent a transfer, contact the shelter with your bank reference.";

/**
 * Checkout refused because sponsorship is switched off (src/lib/sponsorshipFlag.ts). A supporter
 * whose modal was open at the switch-off can still have paid from its QR, so this says nothing was
 * recorded and what to do, where the bare `SPONSORSHIP_DISABLED_ERROR` would leave them guessing.
 */
export const SPONSORSHIP_SWITCHED_OFF_MESSAGE =
  "Sponsorship is not available at the moment, so no pledge was recorded. If you already sent a transfer, contact the shelter with your bank reference.";

/** Unnamed on purpose: the caller is anonymous, and an archived animal is one staff took down. */
export const SPONSORSHIP_ANIMAL_UNAVAILABLE_MESSAGE =
  "This animal is no longer available for sponsorship, so no pledge was recorded. If you already sent a transfer, contact the shelter with your bank reference.";

const UNVERIFIABLE_NO_CHARGE_CLAIM = /nothing has been charged/i;

export function safeContributionFailureMessage(
  error: string | undefined,
  fallback: string,
): string {
  return error && !UNVERIFIABLE_NO_CHARGE_CLAIM.test(error) ? error : fallback;
}
