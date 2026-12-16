import type { CanonicalRole, UserStatus } from "@/lib/security/permissions";

/**
 * The staff-member shape the admin console renders.
 *
 * Lives in the domain layer, not beside the repository that produces it,
 * because `src/lib/server/` is barred from the browser bundle
 * (docs/architecture/LAYERS.md §L-B2) and the members table is a `"use client"`
 * component. A type-only import would be erased at build time, but the layer
 * guard reads the import graph as text and cannot tell the difference — and
 * neither can a reader skimming the file. Lifting the shape here is the
 * remedy the guard itself recommends.
 *
 * Deliberately excludes `inviteTokenHash`: the projection carries whether an
 * invitation is outstanding, never the credential that would redeem it.
 */
export interface MemberRecord {
  id: string;
  email: string;
  name: string;
  role: CanonicalRole;
  status: UserStatus;
  lastLoginAt: string | null;
  invitedBy: string | null;
  hasPendingInvite: boolean;
  inviteExpiresAt: string | null;
  /** When a PENDING access request lapses; null on every other row. */
  accessRequestExpiresAt: string | null;
  /** The requester's optional note to the approver; kept on a REJECTED row. */
  accessRequestNote: string | null;
  createdAt: string;
  updatedAt: string;
}

/** How long a staff invitation remains redeemable. */
export const INVITE_TTL_HOURS = 72;

/** How long an access request waits for a Super Admin before it lapses (owner, #322). */
export const ACCESS_REQUEST_TTL_DAYS = 7;

/** The longest note a requester may leave for the approver. */
export const ACCESS_REQUEST_NOTE_MAX_LENGTH = 300;

/** The longest name a requester may give; the column is unbounded text. */
export const ACCESS_REQUEST_NAME_MAX_LENGTH = 100;

/** At most one "requests are waiting" alert per this window, however many requests arrive. */
export const ACCESS_REQUEST_ALERT_WINDOW_MS = 10 * 60 * 1000;

/**
 * The one answer every accepted request gets — new, renewed, or for an address that already
 * has an account, a live request or a declined one. The form is public, so a reply that
 * differed by case would tell anyone which addresses belong to shelter staff.
 */
export const ACCESS_REQUEST_RECEIVED_MESSAGE =
  "Thank you. A shelter administrator will review your request. If it is approved, you will " +
  "receive an email invitation to set your password. Requests that are not reviewed within " +
  `${ACCESS_REQUEST_TTL_DAYS} days lapse, and you can ask again.`;

/** The approval list is at MAX_OUTSTANDING_ACCESS_REQUESTS. Same for every caller. */
export const ACCESS_REQUESTS_FULL_MESSAGE =
  "We are not taking new access requests right now. Please try again later, or contact the shelter.";

/** The database could not be read or written. */
export const ACCESS_REQUEST_UNAVAILABLE_MESSAGE =
  "Access requests are temporarily unavailable. Please try again in a few minutes.";

/**
 * The most live (PENDING, unexpired) requests held at once. A request past it is refused
 * with the same neutral wording as any other refusal.
 *
 * ceiling: this bounds what a flood does to the approval list, not where it comes from.
 * The shared per-address and per-email budgets bound one source; a caller spread across many
 * addresses can still fill the list, and real requests are then refused until it drains or a
 * Super Admin rejects the junk. The upgrade is a CAPTCHA on the form.
 */
export const MAX_OUTSTANDING_ACCESS_REQUESTS = 25;

/** Whether a member row is an access request that is still waiting for review. */
export function isLiveAccessRequest(
  member: Pick<MemberRecord, "status" | "accessRequestExpiresAt">,
  now: number = Date.now()
): boolean {
  return (
    member.status === "PENDING" &&
    member.accessRequestExpiresAt !== null &&
    new Date(member.accessRequestExpiresAt).getTime() > now
  );
}

/**
 * The live authorization state of an account, as the database currently has it.
 *
 * Read on every guarded request so a role change or suspension applies at once
 * rather than whenever the 24-hour session cookie happens to expire.
 */
export interface MemberAuthState {
  role: string;
  status: string;
  name: string;
  email: string;
}
