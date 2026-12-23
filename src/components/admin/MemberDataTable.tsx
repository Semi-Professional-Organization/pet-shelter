"use client";

import React, { useCallback, useMemo, useRef } from "react";
import { flexRender, useTable } from "@tanstack/react-table";
import { adminTableFeatures, type AdminColumnDef } from "./adminTableFeatures";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MailWarning,
  Search,
  Send,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AdminPaginationBar,
  AdminToolbar,
  adminSelectClass,
} from "@/components/admin/AdminPrimitives";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { InviteMemberDialog } from "@/components/admin/InviteMemberDialog";
import {
  AccessRequestsPanel,
  ApproveAccessRequestDialog,
  RejectAccessRequestDialog,
} from "@/components/admin/AccessRequestsPanel";
import { isAccessRequestRow, useMemberTableController } from "@/hooks/useMemberTableController";
import { isLiveAccessRequest, type MemberRecord } from "@/lib/domain/member";
import {
  CANONICAL_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  USER_STATUSES,
  type CanonicalRole,
  type UserStatus,
} from "@/lib/security/permissions";

/** Role badge colours. Super Admin reads as elevated, the rest as neutral tiers. */
const ROLE_BADGE: Record<CanonicalRole, string> = {
  SUPER_ADMIN: "bg-highlight-surface text-highlight-text border-highlight-border",
  ANIMAL_MANAGER: "bg-info-surface text-info-text border-info-border",
  CONTENT_EDITOR: "bg-care-surface text-care-text border-care-border",
  VOLUNTEER_COORDINATOR: "bg-warning-surface text-warning-text border-warning-border",
  STAFF: "bg-muted text-muted-foreground border-border",
};

const STATUS_BADGE: Record<UserStatus, string> = {
  ACTIVE: "bg-success-surface text-success-text border-success-border",
  INVITED: "bg-warning-surface text-warning-text border-warning-border",
  SUSPENDED: "bg-danger-surface text-danger-text border-danger-border",
  // An access request waits on an administrator; a rejected one is a closed record.
  PENDING: "bg-info-surface text-info-text border-info-border",
  REJECTED: "bg-neutral-surface text-neutral-text border-neutral-border",
};

/** One name per status, for the badge and the filter alike. */
const STATUS_LABEL: Record<UserStatus, string> = {
  ACTIVE: "Active",
  INVITED: "Invited",
  SUSPENDED: "Suspended",
  PENDING: "Access request",
  REJECTED: "Rejected",
};

function formatLastLogin(iso: string | null): { label: string; muted: boolean } {
  if (!iso) return { label: "Never signed in", muted: true };

  const then = new Date(iso);
  const minutes = Math.floor((Date.now() - then.getTime()) / 60000);

  if (minutes < 1) return { label: "Just now", muted: false };
  if (minutes < 60) return { label: `${minutes}m ago`, muted: false };
  if (minutes < 1440) return { label: `${Math.floor(minutes / 60)}h ago`, muted: false };
  if (minutes < 43200) return { label: `${Math.floor(minutes / 1440)}d ago`, muted: false };

  return {
    label: then.toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" }),
    muted: true,
  };
}

export function MemberDataTable({
  members,
  currentUserId,
  now,
}: {
  /**
   * The roster as the server last rendered it. Not copied into client state:
   * each mutation revalidates the route, so Next re-renders it server-side and
   * delivers the updated rows through this prop in the same response.
   */
  members: MemberRecord[];
  currentUserId: string;
  /**
   * The server's clock when it rendered `members`, in epoch milliseconds: what decides
   * whether an access request has lapsed, in the panel and the table alike. Taken from the
   * server, as BulletinDataTable's `today` is, so the server render and its hydration agree.
   */
  now: number;
}) {
  const { state, handlers } = useMemberTableController(members, currentUserId, now);
  const {
    filteredMembers,
    counts,
    globalFilter,
    statusFilter,
    sorting,
    isInviteOpen,
    inviteDraft,
    roleEditTarget,
    pendingRole,
    suspendTarget,
    accessRequests,
    approveTarget,
    approveRole,
    rejectTarget,
    busyMemberId,
    isSubmitting,
    error,
    notice,
  } = state;
  const {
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
  } = handlers;

  const columns = useMemo<AdminColumnDef<MemberRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name & Email",
        cell: ({ row }) => {
          const member = row.original;
          const isSelf = member.id === currentUserId;
          return (
            <div>
              <div className="flex items-center gap-1.5 font-heading text-base font-bold text-foreground">
                <span
                  className={
                    member.status === "SUSPENDED" || member.status === "REJECTED"
                      ? "text-muted-foreground"
                      : ""
                  }
                >
                  {member.name}
                </span>
                {isSelf && (
                  <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-2xs font-bold uppercase tracking-wider text-muted-foreground">
                    You
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-mono">{member.email}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => {
          // A request holds no access yet, whatever default the row's role column carries.
          if (isAccessRequestRow(row.original)) {
            return <span className="text-xs text-muted-foreground">No access</span>;
          }
          const role = row.original.role;
          return (
            <span
              title={ROLE_DESCRIPTIONS[role]}
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-bold uppercase tracking-wider ${ROLE_BADGE[role]}`}
            >
              {ROLE_LABELS[role]}
            </span>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const member = row.original;
          const expired =
            member.status === "INVITED" &&
            member.inviteExpiresAt !== null &&
            new Date(member.inviteExpiresAt).getTime() < Date.now();
          const lapsed = member.status === "PENDING" && !isLiveAccessRequest(member, now);

          return (
            <div className="space-y-1">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-bold uppercase tracking-wider ${STATUS_BADGE[member.status]}`}
              >
                {STATUS_LABEL[member.status]}
              </span>
              {expired && (
                <p className="flex items-center gap-1 text-2xs font-semibold text-destructive">
                  <MailWarning className="size-3" />
                  Invitation expired
                </p>
              )}
              {lapsed && (
                <p className="flex items-center gap-1 text-2xs font-semibold text-destructive">
                  <Clock className="size-3" />
                  Request lapsed
                </p>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "lastLoginAt",
        header: "Last Login",
        cell: ({ row }) => {
          const { label, muted } = formatLastLogin(row.original.lastLoginAt);
          return (
            <span className={`text-xs ${muted ? "text-muted-foreground" : "text-foreground font-medium"}`}>
              {label}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const member = row.original;
          const isSelf = member.id === currentUserId;
          const isBusy = busyMemberId === member.id;

          // A request is not a member: Edit Role, Suspend, Reactivate and Resend do not apply,
          // and the server refuses them. A waiting one is approved or rejected here as in the
          // panel; a lapsed one can only be rejected, and this filter is the only place it shows.
          // A rejected one has no action: Invite Staff Member reuses its row if wanted.
          if (isAccessRequestRow(member)) {
            if (member.status !== USER_STATUSES.PENDING) return null;
            return (
              <div className="flex items-center gap-1.5">
                {isBusy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                {isLiveAccessRequest(member, now) && (
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={isBusy}
                    onClick={() => handleOpenApprove(member)}
                    aria-label={`Approve ${member.name}'s request`}
                    className="text-xs gap-1 text-success-text"
                  >
                    <UserCheck className="size-3" />
                    Approve
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => handleOpenReject(member)}
                  aria-label={`Reject ${member.name}'s request`}
                  className="text-xs gap-1 text-destructive hover:text-destructive"
                >
                  <UserX className="size-3" />
                  Reject
                </Button>
              </div>
            );
          }

          return (
            <div className="flex items-center gap-1.5">
              {isBusy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}

              {/* A disabled button takes no pointer events, so its title would never
                  show; the reason it is disabled sits on this wrapper instead. */}
              <span className="inline-flex" title={isSelf ? "You cannot change your own role" : undefined}>
                <Button
                  variant="outline"
                  size="xs"
                  // Only a Super Admin reaches this table, and on their own row the server
                  // refuses every role but Super Admin, which they already hold. The dialog
                  // offered all five.
                  disabled={isBusy || isSelf}
                  onClick={() => handleOpenRoleEdit(member)}
                  className="text-xs gap-1 disabled:opacity-40"
                  title="Change this member's access level"
                >
                  <UserCog className="size-3" />
                  Edit Role
                </Button>
              </span>

              {member.status === USER_STATUSES.INVITED && (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => handleResendInvite(member)}
                  className="text-xs gap-1"
                  title="Issue a new invitation link and email it again"
                >
                  <Send className="size-3" />
                  Resend
                </Button>
              )}

              {member.status === USER_STATUSES.SUSPENDED ? (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => handleStatusChange(member, USER_STATUSES.ACTIVE)}
                  className="text-xs gap-1 text-success-text"
                >
                  <ShieldCheck className="size-3" />
                  Reactivate
                </Button>
              ) : (
                <span className="inline-flex" title={isSelf ? "You cannot suspend your own account" : undefined}>
                  <Button
                    variant="outline"
                    size="xs"
                    // Self-suspension would lock the operator out of the console
                    // they are standing in; the server refuses it too.
                    disabled={isBusy || isSelf}
                    onClick={() => setSuspendTarget(member)}
                    className="text-xs gap-1 text-destructive hover:text-destructive disabled:opacity-40"
                    title="Suspend this account"
                  >
                    <ShieldOff className="size-3" />
                    Suspend
                  </Button>
                </span>
              )}
            </div>
          );
        },
      },
    ],
    [
      currentUserId,
      now,
      busyMemberId,
      handleOpenRoleEdit,
      handleResendInvite,
      handleStatusChange,
      setSuspendTarget,
      handleOpenApprove,
      handleOpenReject,
    ]
  );

  /*
   * Focus once a decision closes its dialog. Base UI hands it back to the button that opened
   * the dialog, but the revalidated roster then removes that button's row, or the whole panel
   * with the last request, and focus fell to <body>. The roster can arrive before or after the
   * dialog closes, so the target is one the decision cannot remove: the next request's Approve
   * button, else the panel heading while other requests remain, else Invite Staff Member.
   * Cancelling keeps Base UI's default and returns to the opener, whose row stays.
   *
   * ceiling: read from the panel's DOM as the dialog closes. If that same roster update also
   * removes the neighbouring request (another admin handled it meanwhile), focus is lost as
   * before. A decision taken from a row under the status filter also lands in the panel.
   */
  const panelHeadingRef = useRef<HTMLHeadingElement>(null);
  const inviteButtonRef = useRef<HTMLButtonElement>(null);
  /** The request whose dialog is closing on a decision; null when it closes on a cancel. */
  const decidingIdRef = useRef<string | null>(null);

  const focusAfterDecision = useCallback((): HTMLElement | boolean => {
    const decidedId = decidingIdRef.current;
    decidingIdRef.current = null;
    if (decidedId === null) return true;

    // Null once the panel has gone, which it does with its last request.
    const heading = panelHeadingRef.current;
    const invite = inviteButtonRef.current ?? true;
    const buttons = Array.from(
      heading?.closest("section")?.querySelectorAll<HTMLElement>("[data-approve-request]") ?? []
    );
    const at = buttons.findIndex((button) => button.dataset.approveRequest === decidedId);
    // Its row is still listed (the roster has not arrived): a neighbour, or Invite if it was alone.
    if (at >= 0) return buttons[at + 1] ?? buttons[at - 1] ?? invite;
    // Its row has gone already, and the panel still holds others.
    return heading ?? invite;
  }, []);

  /** Request rows (waiting or rejected) are what the table lists under these two filters. */
  const listsRequests =
    statusFilter === USER_STATUSES.PENDING || statusFilter === USER_STATUSES.REJECTED;

  const table = useTable({
    features: adminTableFeatures,
    data: filteredMembers,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    initialState: { pagination: { pageIndex: 0, pageSize: 8 } },
  });

  return (
    <div className="space-y-6">
      {/* Both live regions stay mounted, so an outcome is announced when it arrives. They sit
          above the requests panel: Approve and Reject are pressed there, and below it the
          answer was off-screen once a few requests were waiting. An empty region still takes
          this stack's margin, so the wrappers opt out of it and the banners carry their own. */}
      <div role="status" className="mb-0">
        {notice && (
          <div className="mb-6 flex items-center gap-2 rounded-md border border-success-border bg-success-surface p-3.5 text-xs text-success-text">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      <div role="alert" className="mb-0">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <AccessRequestsPanel
        requests={accessRequests}
        busyMemberId={busyMemberId}
        onApprove={handleOpenApprove}
        onReject={handleOpenReject}
        headingRef={panelHeadingRef}
      />

      {/* Toolbar */}
      <AdminToolbar>
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="Filter by name, email or role..."
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="pl-9 text-xs sm:text-sm py-2"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-member-status"
              className="text-xs font-semibold text-muted-foreground whitespace-nowrap"
            >
              Status:
            </label>
            <select
              id="filter-member-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className={adminSelectClass}
            >
              <option value="all">All Members ({counts.all})</option>
              {(Object.keys(STATUS_LABEL) as UserStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]} ({counts[status]})
                </option>
              ))}
            </select>
          </div>
        </div>

        <Button
          ref={inviteButtonRef}
          size="sm"
          onClick={handleOpenInvite}
          className="gap-1.5 text-xs font-semibold"
        >
          <UserPlus className="size-3.5" aria-hidden="true" />
          Invite Staff Member
        </Button>
      </AdminToolbar>

      {/* Roster */}
      <Card size="none">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th key={header.id} className="p-3.5 sm:p-4">
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-border/60">
              {table.getRowModel().rows.length > 0 ? (
                table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-muted/30 transition-colors ${
                      row.original.status === "SUSPENDED" || row.original.status === "REJECTED"
                        ? "bg-muted/15 opacity-80"
                        : ""
                    }`}
                  >
                    {row.getAllCells().map((cell) => (
                      <td key={cell.id} className="p-3.5 sm:p-4 align-middle">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={columns.length} className="p-8 text-center text-muted-foreground">
                    <Users className="size-6 mx-auto mb-2 text-muted-foreground/60" aria-hidden="true" />
                    <p className="text-sm font-medium">
                      {listsRequests
                        ? "No requests match the selected filters."
                        : "No staff members match the selected filters."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <AdminPaginationBar
          shownCount={table.getRowModel().rows.length}
          totalCount={filteredMembers.length}
          itemLabel={listsRequests ? "requests" : "staff accounts"}
          pageIndex={table.state.pagination.pageIndex}
          pageCount={table.getPageCount()}
          canPrevious={table.getCanPreviousPage()}
          canNext={table.getCanNextPage()}
          onPrevious={() => table.previousPage()}
          onNext={() => table.nextPage()}
        />
      </Card>

      <ApproveAccessRequestDialog
        target={approveTarget}
        role={approveRole}
        isSubmitting={approveTarget !== null && busyMemberId === approveTarget.id}
        onRoleChange={setApproveRole}
        onClose={() => setApproveTarget(null)}
        onSubmit={() => {
          decidingIdRef.current = approveTarget?.id ?? null;
          handleApproveSubmit();
        }}
        finalFocus={focusAfterDecision}
      />

      <RejectAccessRequestDialog
        target={rejectTarget}
        isSubmitting={rejectTarget !== null && busyMemberId === rejectTarget.id}
        onClose={() => setRejectTarget(null)}
        onConfirm={() => {
          decidingIdRef.current = rejectTarget?.id ?? null;
          handleRejectSubmit();
        }}
        finalFocus={focusAfterDecision}
      />

      <InviteMemberDialog
        open={isInviteOpen}
        draft={inviteDraft}
        isSubmitting={isSubmitting}
        onOpenChange={setIsInviteOpen}
        onChange={setInviteDraft}
        onSubmit={handleInviteSubmit}
      />

      {/* Edit Role */}
      <Dialog
        open={roleEditTarget !== null}
        onOpenChange={(open) => !open && setRoleEditTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change Access Level</DialogTitle>
            <DialogDescription>
              {roleEditTarget
                ? `Set what ${roleEditTarget.name} can reach in the admin console.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            {CANONICAL_ROLES.map((role) => (
              <label
                key={role}
                className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors ${
                  pendingRole === role
                    ? "border-foreground bg-muted/50"
                    : "border-border hover:bg-muted/30"
                }`}
              >
                <input
                  type="radio"
                  name="member-role"
                  value={role}
                  checked={pendingRole === role}
                  onChange={() => setPendingRole(role)}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-bold text-foreground">{ROLE_LABELS[role]}</div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {ROLE_DESCRIPTIONS[role]}
                  </p>
                </div>
              </label>
            ))}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRoleEditTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleRoleSubmit}
              disabled={isSubmitting || pendingRole === roleEditTarget?.role}
              className="gap-1.5"
            >
              {isSubmitting && <Loader2 className="size-3.5 animate-spin" />}
              Save Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend confirmation */}
      <Dialog
        open={suspendTarget !== null}
        onOpenChange={(open) => !open && setSuspendTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Suspend {suspendTarget?.name}?</DialogTitle>
            <DialogDescription>
              They will be signed out of the admin console on their next request and
              will not be able to sign in again until reactivated. Their records and
              audit history are kept.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={busyMemberId === suspendTarget?.id}
              onClick={() =>
                suspendTarget && handleStatusChange(suspendTarget, USER_STATUSES.SUSPENDED)
              }
              className="gap-1.5"
            >
              {busyMemberId === suspendTarget?.id && <Loader2 className="size-3.5 animate-spin" />}
              Suspend Access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
