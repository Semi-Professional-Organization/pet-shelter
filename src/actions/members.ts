"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/security/dal";
import {
  PERMISSIONS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  USER_STATUSES,
  isAuthorizationError,
  statusForError,
} from "@/lib/security/rbac";
import { hashPassword } from "@/lib/security/crypto";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { recordAuditLog } from "@/lib/domain/auditLog";
import { sendStaffInvitationEmail } from "@/lib/email";
import { startSession, type SessionUser } from "@/lib/security/session";
import {
  INVITE_REDEMPTION_FAILED_MESSAGE,
  countActiveSuperAdmins,
  createInvitedMember,
  findMemberByEmail,
  findMemberById,
  inviteFromAccessRequest,
  listMemberRecords,
  rejectAccessRequestRecord,
  reissueInvite,
  updateMemberRoleRecord,
  updateMemberStatusRecord,
  verifyInviteToken,
  activateInvitedMember,
  type MemberRecord,
} from "@/lib/server/memberStore";
import {
  acceptInvitationSchema,
  approveAccessRequestSchema,
  inviteMemberSchema,
  rejectAccessRequestSchema,
  toggleMemberStatusSchema,
  updateMemberRoleSchema,
} from "@/lib/validations/member";
import type { CanonicalRole, UserStatus } from "@/lib/security/permissions";

const MEMBERS_PATH = "/admin/members";

/**
 * Every action returns a discriminated result rather than throwing.
 *
 * `status` carries the HTTP semantics the requirement asks for (403 for an
 * authenticated-but-underprivileged caller, 401 when signed out) without
 * forcing a navigation interrupt, which would be wrong inside a data table.
 * The route itself renders a real HTTP 403 via `forbidden()`.
 */
export interface ActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
  status?: number;
}

/** Prisma's unique-constraint violation. */
function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * Converts a thrown error into a client-safe result.
 *
 * Only the guard errors this module raises deliberately carry their message
 * outward — they are written for the operator. Anything else (a Prisma failure,
 * a connection error) gets the caller's fallback, because those messages embed
 * schema and query detail that has no business reaching a browser. The server
 * log gets the operation and the error's codes, since the text can quote a member.
 */
function toFailure(error: unknown, fallback: string): ActionResult<never> {
  if (isAuthorizationError(error)) {
    return { success: false, error: error.message, status: statusForError(error) };
  }

  if (isUniqueConstraintError(error)) {
    // Loses the race against a concurrent invite for the same address.
    return {
      success: false,
      error: "That email address already has a staff account.",
      status: 409,
    };
  }

  console.error("[members action]", fallback, describeFailureWithoutValues(error));
  return { success: false, error: fallback, status: 500 };
}

/**
 * PENDING and REJECTED rows are access requests, not members. Their only ways forward are
 * Approve, Reject and Invite; the role and status controls would otherwise let "Reactivate"
 * approve a stranger without an invitation (and audit it as a reactivation), or "Suspend"
 * overwrite a declined request's record.
 */
function refuseAccessRequestTarget(target: MemberRecord): ActionResult<never> | null {
  if (target.status === USER_STATUSES.PENDING || target.status === USER_STATUSES.REJECTED) {
    return {
      success: false,
      error: "This is an access request, not a member. Use Approve or Reject instead.",
      status: 409,
    };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Read                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Lists all staff accounts with role, status and last login.
 */
export async function listMembers(): Promise<ActionResult<MemberRecord[]>> {
  try {
    await requirePermission(PERMISSIONS.VIEW_MEMBERS);
    const members = await listMemberRecords();
    return { success: true, data: members, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to load staff members.");
  }
}

/* -------------------------------------------------------------------------- */
/*  Invite                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Creates an INVITED staff account and dispatches an invitation email.
 *
 * The account exists immediately (so the roster shows it as pending) but holds
 * an unusable password until the recipient redeems the emailed token.
 */
export async function inviteMember(
  email: string,
  name: string,
  role: CanonicalRole
): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const parsed = inviteMemberSchema.safeParse({ email, name, role });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid invitation details.",
        status: 400,
      };
    }

    // Bound outbound mail and account creation per administrator.
    const limit = checkRateLimit(`invite-member:${actor.id}`, 10, 60_000);
    if (!limit.success) {
      return {
        success: false,
        error: `Too many invitations sent. Please wait ${limit.retryAfterSeconds} seconds.`,
        status: 429,
      };
    }

    const existing = await findMemberByEmail(parsed.data.email);
    const isRequest =
      existing?.status === USER_STATUSES.PENDING || existing?.status === USER_STATUSES.REJECTED;
    if (existing && !isRequest) {
      return {
        success: false,
        error: `${parsed.data.email} already has a staff account (${existing.status.toLowerCase()}).`,
        status: 409,
      };
    }

    // An address that once asked for access — still waiting, lapsed, or declined — is invited on
    // the same row, so its request history stays attached to the member it became.
    const issued = existing
      ? await inviteFromAccessRequest({
          userId: existing.id,
          role: parsed.data.role,
          invitedBy: actor.id,
          mode: "invite",
          name: parsed.data.name,
        })
      : await createInvitedMember({
          email: parsed.data.email,
          name: parsed.data.name,
          role: parsed.data.role,
          invitedBy: actor.id,
        });
    if (!issued) {
      // The request was approved or invited by someone else between the read and the write.
      return {
        success: false,
        error: `${parsed.data.email} was just handled by another administrator. Refresh the list.`,
        status: 409,
      };
    }
    const { member, token, expiresAt } = issued;

    const emailResult = await sendStaffInvitationEmail({
      email: member.email,
      name: member.name,
      roleLabel: ROLE_LABELS[member.role],
      roleDescription: ROLE_DESCRIPTIONS[member.role],
      token,
      expiresAt,
      invitedByName: actor.name,
      userId: member.id,
    });

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "MEMBER_INVITED",
      entity: "User",
      entityId: member.id,
      details: {
        invitedEmail: member.email,
        invitedName: member.name,
        assignedRole: member.role,
        inviteExpiresAt: expiresAt.toISOString(),
        emailDispatched: emailResult.success,
        emailSimulated: Boolean(emailResult.simulated),
        ...(existing ? { fromAccessRequestStatus: existing.status } : {}),
      },
    });

    revalidatePath(MEMBERS_PATH);

    if (!emailResult.success) {
      // The account is real and the invitation is resendable, so this is a
      // partial success, not a rollback.
      return {
        success: true,
        data: member,
        error: `Account created, but the invitation email failed to send (${emailResult.error}). Use "Resend" on their row.`,
        status: 201,
      };
    }

    return { success: true, data: member, status: 201 };
  } catch (error) {
    return toFailure(error, "Failed to invite staff member.");
  }
}

/**
 * Mints a fresh invitation token for a pending member and re-sends the email.
 * The previously issued link stops working immediately.
 */
export async function resendInvitation(userId: string): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const target = await findMemberById(userId);
    if (!target) {
      return { success: false, error: "Staff member not found.", status: 404 };
    }
    if (target.status !== USER_STATUSES.INVITED) {
      return {
        success: false,
        error: "Only members with a pending invitation can be re-invited.",
        status: 409,
      };
    }

    const limit = checkRateLimit(`resend-invite:${userId}`, 3, 60_000);
    if (!limit.success) {
      return {
        success: false,
        error: `Invitation already re-sent. Please wait ${limit.retryAfterSeconds} seconds.`,
        status: 429,
      };
    }

    const { member, token, expiresAt } = await reissueInvite(userId);

    const emailResult = await sendStaffInvitationEmail({
      email: member.email,
      name: member.name,
      roleLabel: ROLE_LABELS[member.role],
      roleDescription: ROLE_DESCRIPTIONS[member.role],
      token,
      expiresAt,
      invitedByName: actor.name,
      userId: member.id,
    });

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "MEMBER_INVITE_RESENT",
      entity: "User",
      entityId: member.id,
      details: {
        invitedEmail: member.email,
        inviteExpiresAt: expiresAt.toISOString(),
        emailDispatched: emailResult.success,
      },
    });

    revalidatePath(MEMBERS_PATH);

    if (!emailResult.success) {
      return {
        success: false,
        error: `Could not send the invitation email: ${emailResult.error}`,
        status: 502,
      };
    }

    return { success: true, data: member, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to resend invitation.");
  }
}

/* -------------------------------------------------------------------------- */
/*  Role & status                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Changes a member's role. Restricted to holders of MANAGE_MEMBERS, which in
 * the shipped matrix means SUPER_ADMIN alone.
 *
 * Two lockouts are blocked outright: demoting yourself, and removing the last
 * active super admin. Either would leave the platform with no one able to
 * restore access.
 */
export async function updateMemberRole(
  userId: string,
  newRole: CanonicalRole
): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const parsed = updateMemberRoleSchema.safeParse({ userId, newRole });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid role change.",
        status: 400,
      };
    }

    const target = await findMemberById(parsed.data.userId);
    if (!target) {
      return { success: false, error: "Staff member not found.", status: 404 };
    }
    const requestRefusal = refuseAccessRequestTarget(target);
    if (requestRefusal) return requestRefusal;

    if (target.role === parsed.data.newRole) {
      return { success: true, data: target, status: 200 };
    }

    if (target.id === actor.id && parsed.data.newRole !== "SUPER_ADMIN") {
      return {
        success: false,
        error: "You cannot remove your own Super Admin role. Ask another Super Admin to do it.",
        status: 409,
      };
    }

    // Currently unreachable, and kept deliberately: MANAGE_MEMBERS is held only
    // by SUPER_ADMIN and the DAL requires an ACTIVE row, so the actor is always
    // a second active Super Admin and the count is always >= 2. The lockout is
    // actually prevented by the self-demotion check above. This becomes the
    // load-bearing guard the moment MANAGE_MEMBERS is delegated to another role.
    if (target.role === "SUPER_ADMIN" && parsed.data.newRole !== "SUPER_ADMIN") {
      const remaining = await countActiveSuperAdmins();
      if (remaining <= 1) {
        return {
          success: false,
          error: "At least one active Super Admin must remain. Promote someone else first.",
          status: 409,
        };
      }
    }

    const updated = await updateMemberRoleRecord(parsed.data.userId, parsed.data.newRole);

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "MEMBER_ROLE_CHANGED",
      entity: "User",
      entityId: updated.id,
      details: {
        memberEmail: updated.email,
        previousRole: target.role,
        newRole: updated.role,
      },
    });

    revalidatePath(MEMBERS_PATH);
    return { success: true, data: updated, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to update member role.");
  }
}

/**
 * Activates or suspends a member.
 *
 * Suspension takes effect on the suspended member's very next request: the same write deletes their
 * sessions, and `getVerifiedSession()` re-reads their status in any case.
 */
export async function toggleMemberStatus(
  userId: string,
  status: UserStatus
): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const parsed = toggleMemberStatusSchema.safeParse({ userId, status });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid status change.",
        status: 400,
      };
    }
    const nextStatus = parsed.data.status as UserStatus;

    const target = await findMemberById(parsed.data.userId);
    if (!target) {
      return { success: false, error: "Staff member not found.", status: 404 };
    }
    const requestRefusal = refuseAccessRequestTarget(target);
    if (requestRefusal) return requestRefusal;

    // Somebody else reactivated them first. Writing it again would end a session they have started since.
    if (nextStatus === USER_STATUSES.ACTIVE && target.status === USER_STATUSES.ACTIVE) {
      revalidatePath(MEMBERS_PATH);
      return { success: true, data: target, status: 200 };
    }

    if (target.id === actor.id && nextStatus === USER_STATUSES.SUSPENDED) {
      return {
        success: false,
        error: "You cannot suspend your own account.",
        status: 409,
      };
    }

    // Unreachable for the same reason as the role guard above, and kept for the
    // same reason. See the note in updateMemberRole.
    if (
      nextStatus === USER_STATUSES.SUSPENDED &&
      target.role === "SUPER_ADMIN" &&
      target.status === USER_STATUSES.ACTIVE
    ) {
      const remaining = await countActiveSuperAdmins();
      if (remaining <= 1) {
        return {
          success: false,
          error: "At least one active Super Admin must remain. Promote someone else first.",
          status: 409,
        };
      }
    }

    // Reactivating someone who never redeemed their invitation would hand them
    // an active account with an unusable password and no way in.
    if (nextStatus === USER_STATUSES.ACTIVE && target.status === USER_STATUSES.INVITED) {
      return {
        success: false,
        error: "This member has not accepted their invitation yet. Resend it instead.",
        status: 409,
      };
    }

    const updated = await updateMemberStatusRecord(parsed.data.userId, nextStatus);

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action:
        nextStatus === USER_STATUSES.SUSPENDED ? "MEMBER_SUSPENDED" : "MEMBER_REACTIVATED",
      entity: "User",
      entityId: updated.id,
      details: {
        memberEmail: updated.email,
        previousStatus: target.status,
        newStatus: updated.status,
        memberRole: updated.role,
      },
    });

    revalidatePath(MEMBERS_PATH);
    return { success: true, data: updated, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to update member status.");
  }
}

/* -------------------------------------------------------------------------- */
/*  Access requests (#322)                                                    */
/* -------------------------------------------------------------------------- */

/**
 * What a decision on an access request answers when its conditional write matched nothing: a
 * second administrator decided first, the request lapsed, or the requester renewed it after the
 * page was loaded. Each of these is fixed by reloading the list, which the action does too.
 */
const ACCESS_REQUEST_CHANGED_MESSAGE =
  "This request was already handled, or it has changed. Refresh the list.";

/**
 * Approves a live access request: it becomes an ordinary INVITED member with the chosen role,
 * and the invitation email goes out. The requester gets access only by using that link, which
 * is what proves they own the address — the request itself proved nothing.
 *
 * `expectedExpiresAt` is the request's `accessRequestExpiresAt` exactly as the page received it.
 * The write is conditional on the row still being that live PENDING request. A second
 * administrator approving or rejecting at the same moment, approval of a request that has just
 * lapsed, or approval of a request renewed since the page loaded changes nothing and answers 409.
 */
export async function approveAccessRequest(
  userId: string,
  role: CanonicalRole,
  expectedExpiresAt: string
): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const parsed = approveAccessRequestSchema.safeParse({ userId, role, expectedExpiresAt });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid approval.",
        status: 400,
      };
    }

    // Bound outbound mail per administrator, on the same budget as inviting.
    const limit = checkRateLimit(`invite-member:${actor.id}`, 10, 60_000);
    if (!limit.success) {
      return {
        success: false,
        error: `Too many invitations sent. Please wait ${limit.retryAfterSeconds} seconds.`,
        status: 429,
      };
    }

    const issued = await inviteFromAccessRequest({
      userId: parsed.data.userId,
      role: parsed.data.role,
      invitedBy: actor.id,
      mode: "approve",
      expectedExpiresAt: new Date(parsed.data.expectedExpiresAt),
    });
    if (!issued) {
      // The page is stale, so it is re-rendered rather than left offering the same dead buttons.
      revalidatePath(MEMBERS_PATH);
      return { success: false, error: ACCESS_REQUEST_CHANGED_MESSAGE, status: 409 };
    }
    const { member, token, expiresAt } = issued;

    const emailResult = await sendStaffInvitationEmail({
      email: member.email,
      name: member.name,
      roleLabel: ROLE_LABELS[member.role],
      roleDescription: ROLE_DESCRIPTIONS[member.role],
      token,
      expiresAt,
      invitedByName: actor.name,
      userId: member.id,
    });

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "MEMBER_REQUEST_APPROVED",
      entity: "User",
      entityId: member.id,
      details: {
        memberEmail: member.email,
        memberName: member.name,
        assignedRole: member.role,
        inviteExpiresAt: expiresAt.toISOString(),
        emailDispatched: emailResult.success,
        emailSimulated: Boolean(emailResult.simulated),
      },
    });

    revalidatePath(MEMBERS_PATH);

    if (!emailResult.success) {
      // The invitation exists and is resendable, so this is a partial success, as in inviteMember.
      return {
        success: true,
        data: member,
        error: `Request approved, but the invitation email failed to send (${emailResult.error}). Use "Resend" on their row.`,
        status: 200,
      };
    }

    return { success: true, data: member, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to approve the access request.");
  }
}

/**
 * Declines an access request, lapsed or not. The row is kept as a record (owner's decision,
 * #322) with its name, address and note; who declined it and when is this audit entry. The
 * address can still be let in later through Invite, which reuses the row.
 *
 * `expectedExpiresAt` is the request's `accessRequestExpiresAt` exactly as the page received it,
 * so a Reject aimed at a lapsed request cannot land on the fresh one the requester has since
 * renewed it into, whose note nobody has read. That answers 409, like a decision someone else
 * made first.
 */
export async function rejectAccessRequest(
  userId: string,
  expectedExpiresAt: string
): Promise<ActionResult<MemberRecord>> {
  try {
    const actor = await requirePermission(PERMISSIONS.MANAGE_MEMBERS);

    const parsed = rejectAccessRequestSchema.safeParse({ userId, expectedExpiresAt });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid request.",
        status: 400,
      };
    }

    const rejected = await rejectAccessRequestRecord(
      parsed.data.userId,
      new Date(parsed.data.expectedExpiresAt)
    );
    if (!rejected) {
      revalidatePath(MEMBERS_PATH);
      return { success: false, error: ACCESS_REQUEST_CHANGED_MESSAGE, status: 409 };
    }

    recordAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "MEMBER_REQUEST_REJECTED",
      entity: "User",
      entityId: rejected.id,
      details: { memberEmail: rejected.email, memberName: rejected.name },
    });

    revalidatePath(MEMBERS_PATH);
    return { success: true, data: rejected, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to reject the access request.");
  }
}

/* -------------------------------------------------------------------------- */
/*  Invitation redemption (public)                                            */
/* -------------------------------------------------------------------------- */

/**
 * Redeems a staff invitation: verifies the token, sets the chosen password,
 * activates the account and signs the new member in.
 *
 * Deliberately unauthenticated — the emailed token is the credential. Every
 * failure returns INVITE_REDEMPTION_FAILED_MESSAGE regardless of cause, so the
 * endpoint cannot be used to enumerate which staff emails exist; the real
 * reason is recorded in the audit log instead.
 */
export async function acceptInvitation(input: {
  email: string;
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult<SessionUser>> {
  try {
    const parsed = acceptInvitationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid invitation details.",
        status: 400,
      };
    }

    // The emailed token is the credential here, and the email beside it is
    // supplied by whoever is calling — so the per-email budget below is reset
    // by varying the address, and the token is enumerable at five guesses per
    // minute per address tried. This budget is the one that actually bounds
    // redemption attempts, because its key is not the caller's to choose.
    const addressLimit = await checkAddressRateLimit("accept-invite", 15, 60_000);
    if (addressLimit.limited) {
      return {
        success: false,
        error: `Too many attempts. Please wait ${addressLimit.retryAfterSeconds} seconds.`,
        status: 429,
      };
    }

    const limit = checkRateLimit(`accept-invite:${parsed.data.email}`, 5, 60_000);
    if (!limit.success) {
      return {
        success: false,
        error: `Too many attempts. Please wait ${limit.retryAfterSeconds} seconds.`,
        status: 429,
      };
    }

    // The specific cause goes to the audit log; the caller gets one
    // indistinguishable message so this endpoint cannot be used to probe
    // which addresses have staff accounts or pending invitations.
    const refuse = (reason: string): ActionResult<never> => {
      recordAuditLog({
        actorId: "anonymous",
        actorEmail: parsed.data.email,
        actorRole: "UNKNOWN",
        action: "MEMBER_INVITE_REJECTED",
        entity: "User",
        entityId: parsed.data.email,
        details: { reason },
      });
      return { success: false, error: INVITE_REDEMPTION_FAILED_MESSAGE, status: 400 };
    };

    const verification = await verifyInviteToken(parsed.data.email, parsed.data.token);
    if (!verification.ok) return refuse(verification.reason);

    const member = await activateInvitedMember({
      userId: verification.member.id,
      inviteTokenHash: verification.inviteTokenHash,
      passwordHash: await hashPassword(parsed.data.password),
    });
    if (!member) return refuse("The invitation was used, replaced or withdrawn while it was being accepted.");

    recordAuditLog({
      actorId: member.id,
      actorEmail: member.email,
      actorRole: member.role,
      action: "MEMBER_INVITE_ACCEPTED",
      entity: "User",
      entityId: member.id,
      details: { assignedRole: member.role, invitedBy: member.invitedBy },
    });

    revalidatePath(MEMBERS_PATH);

    // The account is active and the link is spent, whatever happens now. A session that cannot be
    // started is a success without a member in it, and the page then offers the sign-in form.
    const started = await startSession(member.email, parsed.data.password).catch((error: unknown) => {
      if (!isAuthorizationError(error)) console.error("[members action]", "Sign-in after an accepted invitation failed", describeFailureWithoutValues(error));
      return null;
    });
    if (!started?.ok) return { success: true, status: 200 };

    // The session, as sign-in returns its own: the browser caches it as the
    // console's fallback should its first session check fail.
    return { success: true, data: { ...started.user, role: member.role }, status: 200 };
  } catch (error) {
    return toFailure(error, "Failed to activate your staff account.");
  }
}
