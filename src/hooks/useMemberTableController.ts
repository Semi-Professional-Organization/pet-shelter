"use client";

import { useCallback, useMemo, useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import {
  approveAccessRequest,
  inviteMember,
  rejectAccessRequest,
  resendInvitation,
  toggleMemberStatus,
  updateMemberRole,
} from "@/actions/members";
import {
  ACCESS_REQUEST_RETENTION_DAYS,
  INVITE_TTL_HOURS,
  isLiveAccessRequest,
  type MemberRecord,
} from "@/lib/domain/member";
import {
  ROLE_LABELS,
  USER_STATUSES,
  type CanonicalRole,
  type UserStatus,
} from "@/lib/security/permissions";

/** `all` is every member, which excludes access requests: those are not members yet. */
export type MemberStatusFilter = "all" | UserStatus;

/**
 * Whether a row is an access request (#322), waiting or declined, rather than a member. The
 * role and status controls do not apply to one, and the server refuses them if tried.
 */
export function isAccessRequestRow(member: Pick<MemberRecord, "status">): boolean {
  return member.status === USER_STATUSES.PENDING || member.status === USER_STATUSES.REJECTED;
}

export interface InviteDraft {
  name: string;
  email: string;
  role: CanonicalRole;
}

const EMPTY_INVITE: InviteDraft = { name: "", email: "", role: "STAFF" };

/**
 * A server action whose promise rejected: a network drop, a timeout, a deploy in between. The
 * write may or may not have landed, so the message says how to find out rather than guess.
 */
const UNREACHABLE = "Could not reach the server. Refresh the page to see whether the change was made.";
const UNREACHABLE_REQUEST =
  "Could not reach the server. Refresh the page to see whether this request was handled.";

/**
 * View-state controller for the staff roster.
 *
 * The roster itself is NOT held here. Every member action calls
 * `revalidatePath("/admin/members")`, and Next re-renders the route server-side
 * and ships the new RSC payload in the same response, so the updated rows
 * arrive as a fresh `members` prop. Copying them into `useState` would break
 * that: client state is preserved across a server re-render, so the copy would
 * shadow the new data and force a second round-trip to fetch what the first
 * response already contained. This hook therefore owns only genuine view state
 * — filters, sorting, dialogs and in-flight markers.
 */
export function useMemberTableController(
  members: MemberRecord[],
  currentUserId: string,
  /** The server's clock when it rendered `members`; see `MemberDataTable`'s `now`. */
  now: number
) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<MemberStatusFilter>("all");
  const [sorting, setSorting] = useState<SortingState>([{ id: "createdAt", desc: true }]);

  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteDraft, setInviteDraft] = useState<InviteDraft>(EMPTY_INVITE);

  const [roleEditTarget, setRoleEditTarget] = useState<MemberRecord | null>(null);
  const [pendingRole, setPendingRole] = useState<CanonicalRole>("STAFF");
  const [suspendTarget, setSuspendTarget] = useState<MemberRecord | null>(null);

  const [approveTarget, setApproveTarget] = useState<MemberRecord | null>(null);
  /** The role an approval grants. STAFF unless the approver picks another. */
  const [approveRole, setApproveRole] = useState<CanonicalRole>("STAFF");
  const [rejectTarget, setRejectTarget] = useState<MemberRecord | null>(null);

  /** Id of the member currently mid-mutation, so only that row shows a spinner. */
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = useCallback((message: string) => {
    setNotice(message);
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const filteredMembers = useMemo(() => {
    const base =
      statusFilter === "all"
        ? members.filter((member) => !isAccessRequestRow(member))
        : members.filter((member) => member.status === statusFilter);

    const query = globalFilter.trim().toLowerCase();
    if (!query) return base;

    // A request's role column holds the STAFF default but its row shows "No access", so its
    // role is not searched: "staff" would otherwise match every request.
    return base.filter(
      (member) =>
        member.name.toLowerCase().includes(query) ||
        member.email.toLowerCase().includes(query) ||
        (!isAccessRequestRow(member) && member.role.toLowerCase().includes(query))
    );
  }, [members, statusFilter, globalFilter]);

  const counts = useMemo(() => {
    const withStatus = (status: UserStatus) => members.filter((m) => m.status === status).length;
    return {
      all: members.filter((m) => !isAccessRequestRow(m)).length,
      [USER_STATUSES.ACTIVE]: withStatus(USER_STATUSES.ACTIVE),
      [USER_STATUSES.INVITED]: withStatus(USER_STATUSES.INVITED),
      [USER_STATUSES.SUSPENDED]: withStatus(USER_STATUSES.SUSPENDED),
      [USER_STATUSES.PENDING]: withStatus(USER_STATUSES.PENDING),
      [USER_STATUSES.REJECTED]: withStatus(USER_STATUSES.REJECTED),
    };
  }, [members]);

  /**
   * Requests still waiting for review, oldest first: what the Access requests panel lists.
   * A lapsed one is left out (it can no longer be approved) and stays reachable through the
   * status filter, where it can still be rejected.
   *
   * Ordered by expiry, which every ask sets to the same distance ahead: a renewed request
   * keeps its row's first `createdAt`, and sorting by that put a request made today first.
   *
   * ceiling: judged against `now`, the server's clock when the roster last arrived. A request
   * that lapses while the page sits open stays listed until the next refresh, and approving
   * it then gets the server's 409, which says so.
   */
  const accessRequests = useMemo(
    () =>
      members
        .filter((member) => isLiveAccessRequest(member, now))
        .sort(
          (a, b) =>
            new Date(a.accessRequestExpiresAt ?? 0).getTime() -
            new Date(b.accessRequestExpiresAt ?? 0).getTime()
        ),
    [members, now]
  );

  /* ---------------------------------------------------------------------- */
  /*  Mutations                                                             */
  /* ---------------------------------------------------------------------- */

  const handleInviteSubmit = useCallback(async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await inviteMember(inviteDraft.email, inviteDraft.name, inviteDraft.role);

      if (!res.success) {
        setError(res.error || "Could not send the invitation.");
        return;
      }

      // A successful invite can still carry a warning when the email bounced. It asks the
      // admin to Resend, so it stays up until the next action instead of fading with a notice.
      if (res.error) setError(res.error);
      else flashNotice(`Invitation sent to ${inviteDraft.email}. It expires in 72 hours.`);
      setIsInviteOpen(false);
      setInviteDraft(EMPTY_INVITE);
    } catch {
      setError(UNREACHABLE);
    } finally {
      setIsSubmitting(false);
    }
  }, [inviteDraft, flashNotice]);

  const handleRoleSubmit = useCallback(async () => {
    if (!roleEditTarget) return;
    setError(null);
    setIsSubmitting(true);
    setBusyMemberId(roleEditTarget.id);
    try {
      const res = await updateMemberRole(roleEditTarget.id, pendingRole);
      if (!res.success) {
        setError(res.error || "Could not change this member's role.");
        return;
      }
      flashNotice(`${roleEditTarget.name} is now ${pendingRole.replace(/_/g, " ").toLowerCase()}.`);
      setRoleEditTarget(null);
    } catch {
      setError(UNREACHABLE);
    } finally {
      setIsSubmitting(false);
      setBusyMemberId(null);
    }
  }, [roleEditTarget, pendingRole, flashNotice]);

  const handleStatusChange = useCallback(
    async (member: MemberRecord, status: UserStatus) => {
      setError(null);
      setBusyMemberId(member.id);
      try {
        const res = await toggleMemberStatus(member.id, status);
        if (!res.success) {
          setError(res.error || "Could not update this member's status.");
          return;
        }
        flashNotice(
          status === USER_STATUSES.SUSPENDED
            ? `${member.name} has been suspended and signed out.`
            : `${member.name} has been reactivated.`
        );
        setSuspendTarget(null);
      } catch {
        setError(UNREACHABLE);
      } finally {
        setBusyMemberId(null);
      }
    },
    [flashNotice]
  );

  const handleResendInvite = useCallback(
    async (member: MemberRecord) => {
      setError(null);
      setBusyMemberId(member.id);
      try {
        const res = await resendInvitation(member.id);
        if (!res.success) {
          setError(res.error || "Could not resend the invitation.");
          return;
        }
        flashNotice(`A fresh invitation has been sent to ${member.email}.`);
      } catch {
        setError(UNREACHABLE);
      } finally {
        setBusyMemberId(null);
      }
    },
    [flashNotice]
  );

  /*
   * Approve and Reject close their dialog on every answer, not only on success: the error
   * banner sits behind the modal, so a failure that kept the dialog open would be invisible.
   * Every refusal they can get (already handled, changed, lapsed, rate-limited) reads on its
   * own, and so does a call that never got an answer.
   *
   * Each sends the request's expiry as this page received it. A renewal moves it, so the
   * server refuses a decision taken on a version of the request nobody here has read. Every
   * PENDING row carries one; a row without it gets the server's "could not be read" refusal.
   */

  const handleApproveSubmit = useCallback(async () => {
    if (!approveTarget) return;
    const target = approveTarget;
    const role = approveRole;
    setError(null);
    setBusyMemberId(target.id);
    try {
      const res = await approveAccessRequest(target.id, role, target.accessRequestExpiresAt ?? "");
      if (!res.success) {
        setError(res.error || "Could not approve this request.");
        return;
      }
      // Approved, but the email bounced. The invitation exists and must be resent from the
      // member's row, so this stays up until the next action instead of fading with a notice.
      if (res.error) {
        setError(res.error);
        return;
      }
      flashNotice(
        `${target.name} is approved as ${ROLE_LABELS[role]}. An invitation to set a password ` +
          `has been sent to ${target.email}; it expires in ${INVITE_TTL_HOURS} hours.`
      );
    } catch {
      setError(UNREACHABLE_REQUEST);
    } finally {
      // Functional, so an answer arriving after the approver moved on to another request
      // closes only its own dialog and clears only its own row's spinner.
      setApproveTarget((current) => (current?.id === target.id ? null : current));
      setBusyMemberId((current) => (current === target.id ? null : current));
    }
  }, [approveTarget, approveRole, flashNotice]);

  const handleRejectSubmit = useCallback(async () => {
    if (!rejectTarget) return;
    const target = rejectTarget;
    setError(null);
    setBusyMemberId(target.id);
    try {
      const res = await rejectAccessRequest(target.id, target.accessRequestExpiresAt ?? "");
      if (!res.success) {
        setError(res.error || "Could not reject this request.");
        return;
      }
      flashNotice(
        `${target.name}'s request has been rejected. It will be deleted after ${ACCESS_REQUEST_RETENTION_DAYS} days.`
      );
    } catch {
      setError(UNREACHABLE_REQUEST);
    } finally {
      setRejectTarget((current) => (current?.id === target.id ? null : current));
      setBusyMemberId((current) => (current === target.id ? null : current));
    }
  }, [rejectTarget, flashNotice]);

  const handleOpenApprove = useCallback((member: MemberRecord) => {
    setApproveTarget(member);
    setApproveRole("STAFF");
    setError(null);
  }, []);

  const handleOpenReject = useCallback((member: MemberRecord) => {
    setRejectTarget(member);
    setError(null);
  }, []);

  const handleOpenRoleEdit = useCallback((member: MemberRecord) => {
    setRoleEditTarget(member);
    setPendingRole(member.role);
    setError(null);
  }, []);

  const handleOpenInvite = useCallback(() => {
    setInviteDraft(EMPTY_INVITE);
    setError(null);
    setIsInviteOpen(true);
  }, []);

  return {
    state: {
      members,
      filteredMembers,
      accessRequests,
      counts,
      currentUserId,
      globalFilter,
      statusFilter,
      sorting,
      isInviteOpen,
      inviteDraft,
      roleEditTarget,
      pendingRole,
      suspendTarget,
      approveTarget,
      approveRole,
      rejectTarget,
      busyMemberId,
      isSubmitting,
      error,
      notice,
    },
    handlers: {
      setGlobalFilter,
      setStatusFilter,
      setSorting,
      setIsInviteOpen,
      setInviteDraft,
      setRoleEditTarget,
      setPendingRole,
      setSuspendTarget,
      setApproveTarget,
      setApproveRole,
      setRejectTarget,
      setError,
      handleOpenInvite,
      handleOpenRoleEdit,
      handleInviteSubmit,
      handleRoleSubmit,
      handleStatusChange,
      handleResendInvite,
      handleOpenApprove,
      handleOpenReject,
      handleApproveSubmit,
      handleRejectSubmit,
    },
  };
}
