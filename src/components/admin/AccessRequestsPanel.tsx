"use client";

import React from "react";
import { Inbox, Loader2, Mail, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ACCESS_REQUEST_TTL_DAYS, INVITE_TTL_HOURS, type MemberRecord } from "@/lib/domain/member";
import {
  CANONICAL_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type CanonicalRole,
} from "@/lib/security/permissions";

/**
 * The access-request half of Staff & Permissions (#322): the list of people waiting for a
 * Super Admin, and the Approve and Reject dialogs. State and server calls live in
 * `useMemberTableController`; these components only render it.
 *
 * Everything a requester typed (name, email, note) is rendered as React text, never as HTML.
 * The form that collected it is public.
 */

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Live requests, oldest first, above the staff table. Renders nothing when there are none,
 * so the page carries no empty box on the days nobody asks.
 */
export function AccessRequestsPanel({
  requests,
  busyMemberId,
  onApprove,
  onReject,
}: {
  /** Live requests only, already ordered: the controller's `accessRequests`. */
  requests: MemberRecord[];
  busyMemberId: string | null;
  onApprove: (request: MemberRecord) => void;
  onReject: (request: MemberRecord) => void;
}) {
  if (requests.length === 0) return null;

  return (
    <section aria-labelledby="access-requests-heading" className="border border-info-border bg-card">
      <div className="border-b border-border bg-info-surface p-4 sm:p-5">
        <h2
          id="access-requests-heading"
          className="flex items-center gap-2 font-heading text-lg font-bold text-foreground"
        >
          <Inbox className="size-4" />
          Access requests ({requests.length})
        </h2>
        <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
          People who asked for staff access on the sign-in page, oldest first. Approving emails
          them an invitation to set a password; nobody can sign in until they use it. Requests
          lapse after {ACCESS_REQUEST_TTL_DAYS} days.
        </p>
      </div>

      <ul className="divide-y divide-border/60">
        {requests.map((request) => {
          const isBusy = busyMemberId === request.id;
          return (
            <li
              key={request.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
            >
              <div className="min-w-0 space-y-1.5">
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground break-words">
                    {request.name}
                  </h3>
                  <p className="text-xs text-muted-foreground font-mono break-all">{request.email}</p>
                </div>
                {request.accessRequestNote && (
                  <p className="border-l-2 border-border pl-3 text-sm text-foreground whitespace-pre-wrap break-words">
                    {request.accessRequestNote}
                  </p>
                )}
                <p className="text-2xs text-muted-foreground">
                  Requested <time dateTime={request.createdAt}>{formatDate(request.createdAt)}</time>
                  {request.accessRequestExpiresAt && (
                    <>
                      {" · "}Lapses{" "}
                      <time dateTime={request.accessRequestExpiresAt}>
                        {formatDate(request.accessRequestExpiresAt)}
                      </time>
                    </>
                  )}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {isBusy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => onApprove(request)}
                  aria-label={`Approve ${request.name}'s request`}
                  className="text-xs gap-1 text-success-text"
                >
                  <UserCheck className="size-3" />
                  Approve
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isBusy}
                  onClick={() => onReject(request)}
                  aria-label={`Reject ${request.name}'s request`}
                  className="text-xs gap-1 text-destructive hover:text-destructive"
                >
                  <UserX className="size-3" />
                  Reject
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Picks the role an approval grants, STAFF preselected, and sends the invitation. Mounted
 * by the table rather than the panel, because a request row in the table opens it too.
 */
export function ApproveAccessRequestDialog({
  target,
  role,
  isSubmitting,
  onRoleChange,
  onClose,
  onSubmit,
}: {
  target: MemberRecord | null;
  role: CanonicalRole;
  isSubmitting: boolean;
  onRoleChange: (role: CanonicalRole) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Approve ${target?.name ?? ""}'s request`}</DialogTitle>
          <DialogDescription>
            {target
              ? `${target.name} (${target.email}) will get an invitation email, valid for ` +
                `${INVITE_TTL_HOURS} hours, to set a password. They cannot sign in until they use it.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-foreground">
            Access level
          </legend>
          {CANONICAL_ROLES.map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-start gap-3 border p-3 transition-colors ${
                role === option ? "border-foreground bg-muted/50" : "border-border hover:bg-muted/30"
              }`}
            >
              <input
                type="radio"
                name="approve-request-role"
                value={option}
                checked={role === option}
                onChange={() => onRoleChange(option)}
                className="mt-1"
              />
              <div>
                <div className="text-sm font-bold text-foreground">{ROLE_LABELS[option]}</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {ROLE_DESCRIPTIONS[option]}
                </p>
              </div>
            </label>
          ))}
        </fieldset>

        {/* The Invite dialog's warning, word for word (InviteMemberDialog.tsx). */}
        {role === "SUPER_ADMIN" && (
          <div className="border border-warning-border bg-warning-surface p-2.5 text-2xs text-warning-text leading-relaxed">
            Super Admins can manage every record and every other staff account,
            including yours. Grant this only when it is genuinely required.
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={onSubmit} disabled={isSubmitting} className="gap-1.5">
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Mail className="size-3.5" />
            )}
            Approve &amp; Send Invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms a rejection, which keeps the record and cannot be undone from this page. */
export function RejectAccessRequestDialog({
  target,
  isSubmitting,
  onClose,
  onConfirm,
}: {
  target: MemberRecord | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Reject ${target?.name ?? ""}'s request?`}</DialogTitle>
          <DialogDescription>
            They are not given access and no email is sent. The request is kept on record with
            their name, email and note, and asking again will not reopen it. You can still
            invite them later with Invite Staff Member.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="gap-1.5"
          >
            {isSubmitting && <Loader2 className="size-3.5 animate-spin" />}
            Reject Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
