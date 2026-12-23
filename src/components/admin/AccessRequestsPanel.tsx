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
import {
  ACCESS_REQUEST_RETENTION_DAYS,
  ACCESS_REQUEST_TTL_DAYS,
  INVITE_TTL_HOURS,
  type MemberRecord,
} from "@/lib/domain/member";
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

/**
 * A date in shelter time, as the invitation email states its expiry, so the same request reads
 * the same on every machine: the server renders in UTC, which is a day behind Malaysia from
 * 16:00 to midnight UTC.
 */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When the person last asked. Every ask, a renewal included, sets the expiry
 * ACCESS_REQUEST_TTL_DAYS ahead, while `createdAt` stays the row's first ask: a request renewed
 * today showed the date of one that lapsed weeks ago.
 */
function lastAskedAt(request: MemberRecord): string {
  if (!request.accessRequestExpiresAt) return request.createdAt;
  const expiresAt = Date.parse(request.accessRequestExpiresAt);
  return new Date(expiresAt - ACCESS_REQUEST_TTL_DAYS * DAY_MS).toISOString();
}

/** Where a dialog puts focus as it closes; Base UI's `finalFocus`. */
type FinalFocus = React.ComponentProps<typeof DialogContent>["finalFocus"];

/**
 * Live requests, oldest first, above the staff table. Renders nothing when there are none,
 * so the page carries no empty box on the days nobody asks.
 *
 * Each Approve button carries `data-approve-request` with its request's id, and the heading
 * takes focus: that is where the table sends focus once a decision removes a row.
 */
export function AccessRequestsPanel({
  requests,
  busyMemberId,
  onApprove,
  onReject,
  headingRef,
}: {
  /** Live requests only, already ordered: the controller's `accessRequests`. */
  requests: MemberRecord[];
  busyMemberId: string | null;
  onApprove: (request: MemberRecord) => void;
  onReject: (request: MemberRecord) => void;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  if (requests.length === 0) return null;

  return (
    <section
      aria-labelledby="access-requests-heading"
      className="overflow-hidden rounded-card bg-work-panel ring-1 ring-info-border"
    >
      <div className="border-b border-border bg-info-surface p-4 sm:p-5">
        <h2
          id="access-requests-heading"
          ref={headingRef}
          tabIndex={-1}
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
          const askedAt = lastAskedAt(request);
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
                {/* Height-capped: the note is public input, and 300 line breaks would
                    otherwise make one request about 6,000px tall. */}
                {request.accessRequestNote && (
                  <p className="max-h-32 overflow-y-auto border-l-2 border-border pl-3 text-sm text-foreground whitespace-pre-wrap break-words">
                    {request.accessRequestNote}
                  </p>
                )}
                <p className="text-2xs text-muted-foreground">
                  Requested <time dateTime={askedAt}>{formatDate(askedAt)}</time>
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
                  data-approve-request={request.id}
                  className="gap-1 text-success-text"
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
                  className="gap-1 text-destructive hover:text-destructive"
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
  finalFocus,
}: {
  target: MemberRecord | null;
  role: CanonicalRole;
  isSubmitting: boolean;
  onRoleChange: (role: CanonicalRole) => void;
  onClose: () => void;
  onSubmit: () => void;
  finalFocus?: FinalFocus;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" finalFocus={finalFocus}>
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
          <legend className="mb-2 text-sm font-semibold text-foreground">
            Access level
          </legend>
          {CANONICAL_ROLES.map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors ${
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
          <div className="rounded-md border border-warning-border bg-warning-surface p-2.5 text-xs leading-relaxed text-warning-text">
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

/** Confirms a rejection, which cannot be undone from this page. */
export function RejectAccessRequestDialog({
  target,
  isSubmitting,
  onClose,
  onConfirm,
  finalFocus,
}: {
  target: MemberRecord | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
  finalFocus?: FinalFocus;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{`Reject ${target?.name ?? ""}'s request?`}</DialogTitle>
          <DialogDescription>
            They are not given access and no email is sent. The request is deleted after{" "}
            {ACCESS_REQUEST_RETENTION_DAYS} days, and until then asking again will not reopen it.
            The audit log keeps their name and email. You can still invite them later with Invite
            Staff Member.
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
