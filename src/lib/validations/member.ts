import * as z from "zod";
import { CANONICAL_ROLES, USER_STATUSES } from "@/lib/security/permissions";
import { isPublishedStaffPassword, PUBLISHED_PASSWORD_MESSAGE } from "@/lib/security/publishedPasswords";

/**
 * Roles are validated against the canonical five only. The deprecated aliases
 * (ADMIN / COORDINATOR / VOLUNTEER) remain readable but must never be
 * assignable through the admin UI, or the migration would never finish.
 */
export const canonicalRoleSchema = z.enum(CANONICAL_ROLES);

/**
 * A staff email address, read the same way on every path that ends in an invitation: the public
 * access-request form, Invite, and redemption at /admin/invite. An address one of them takes and
 * another refuses is a dead end. A request the form accepted but redemption refused would be
 * approved, emailed a link, and never activate (#322).
 *
 * Kept strict on purpose. It refuses internationalised and bidi-crafted addresses, and that is
 * what stops an address that renders as a shelter-domain one from ever being redeemed. Loosen
 * it only for all three paths at once.
 */
export const staffEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email address is required")
  .email("Enter a valid email address");

export const inviteMemberSchema = z.object({
  email: staffEmailSchema,
  name: z.string().trim().min(2, "Enter the member's full name"),
  role: canonicalRoleSchema,
});

export const updateMemberRoleSchema = z.object({
  userId: z.string().trim().min(1, "A member must be selected"),
  newRole: canonicalRoleSchema,
});

export const toggleMemberStatusSchema = z.object({
  userId: z.string().trim().min(1, "A member must be selected"),
  // INVITED is not settable by hand: it is a consequence of inviteMember().
  status: z.enum([USER_STATUSES.ACTIVE, USER_STATUSES.SUSPENDED]),
});

/**
 * The request's `accessRequestExpiresAt` exactly as the deciding page received it. A renewal
 * moves it, so a decision made from a page loaded before the renewal matches no row.
 */
const expectedExpiresAtSchema = z.iso.datetime("This request could not be read. Refresh the list.");

/** Approving an access request names the role it is granted; the picker preselects STAFF. */
export const approveAccessRequestSchema = z.object({
  userId: z.string().trim().min(1, "A request must be selected"),
  role: canonicalRoleSchema,
  expectedExpiresAt: expectedExpiresAtSchema,
});

export const rejectAccessRequestSchema = z.object({
  userId: z.string().trim().min(1, "A request must be selected"),
  expectedExpiresAt: expectedExpiresAtSchema,
});

export const acceptInvitationSchema = z
  .object({
    // Not loosened by sharing: `.min(1)` refuses only the empty string, which `.email()` refused already.
    email: staffEmailSchema,
    token: z.string().trim().min(1, "This invitation link is incomplete"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters in length")
      .refine((password) => !isPublishedStaffPassword(password), PUBLISHED_PASSWORD_MESSAGE),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type InviteMemberInput = z.input<typeof inviteMemberSchema>;
export type UpdateMemberRoleInput = z.input<typeof updateMemberRoleSchema>;
export type ToggleMemberStatusInput = z.input<typeof toggleMemberStatusSchema>;
export type AcceptInvitationInput = z.input<typeof acceptInvitationSchema>;
export type ApproveAccessRequestInput = z.input<typeof approveAccessRequestSchema>;
