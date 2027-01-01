"use client";

import React, { useEffect, useRef, useState } from "react";
import { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { adminFieldSelectClass } from "@/components/admin/AdminPrimitives";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CheckCircle2,
  XCircle,
  Mail,
  Phone,
  MapPin,
  Home,
  User,
  Calendar,
  Send,
  Loader2,
  Copy,
  Check,
  MessageCircle,
  House,
} from "lucide-react";
import { recordApplicationHomeVisit, scheduleApplicationInterview } from "@/actions/applications";
import { LOST_ANSWER_MESSAGE, type DecisionToSave } from "@/hooks/useApplicationTableController";
import {
  combineInterviewDateTime,
  isAfterNowAtTheShelter,
  shelterClock,
  splitInterviewDateTime,
} from "@/lib/domain/applicationWorkflow";
import { localDayString } from "@/lib/domain/calendarDay";
import {
  HOME_VISIT_NOT_YET_MESSAGE,
  type ApplicationChangeRefusal,
  type SeenApplication,
  type UpdateApplicationStatusResult,
} from "@/lib/validations/application";
import { CANONICAL_ROLES, PERMISSIONS, ROLE_LABELS, roleHasPermission } from "@/lib/security/permissions";
import {
  APPLICATION_STATUS_SEQUENCE,
  getApplicationStatusPresentation,
} from "@/lib/presentation/applicationStatusPresentation";

// Who a reader should ask, read from the permission matrix rather than named here, so the
// notice follows the matrix the actions enforce. "Super Admin or Volunteer Coordinator" today.
const REVIEWER_ROLES = new Intl.ListFormat("en", { type: "disjunction" }).format(
  CANONICAL_ROLES.filter((role) => roleHasPermission(role, PERMISSIONS.REVIEW_APPLICATIONS)).map(
    (role) => ROLE_LABELS[role]
  )
);

/** As `LOST_ANSWER_MESSAGE`, for a visit, which shows on neither the status nor the notes. */
const LOST_VISIT_MESSAGE =
  "The connection was lost before the server answered, so this visit may have been recorded. Open the application in another tab and check its Home Visit tab before trying again.";

/** The visit on record, or today at ten, or now when that is still to come: a visit has happened (#357). */
function homeVisitDefault(recordedAt: string | null | undefined): { date: string; time: string } {
  const recorded = recordedAt && !isAfterNowAtTheShelter(recordedAt) ? splitInterviewDateTime(recordedAt) : null;
  const now = shelterClock();
  return recorded ?? { date: now.date, time: now.time < "10:00" ? now.time : "10:00" };
}

const DEFAULT_MEETING_LOCATION = "Hope for Strays Shelter, No. 18 Jalan SS 2/72, Petaling Jaya";

interface ApplicationDetailDialogProps {
  /**
   * The application as the board's current list has it, so it follows the server after a
   * change. The board refreshes from the server after every action, scheduling and home visits
   * included, so the dialog reports and writes nothing to the board itself.
   */
  application: AdoptionApplicationRecord | null;
  /** A change to this application is still in flight, so the form waits for the row it leaves. */
  changing: boolean;
  /** An approval closed it without an email, so the next save with the box ticked sends it. */
  emailOwed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves with the server's answer, which the dialog waits for before it reports. */
  onUpdateStatus: (id: string, decision: DecisionToSave) => Promise<UpdateApplicationStatusResult>;
  /** The application no longer exists, so the board says so: this dialog has nothing left to show. */
  onGone: (application: AdoptionApplicationRecord) => void;
  /**
   * REVIEW_APPLICATIONS. Without it the decision, scheduling and home visit tabs are not
   * offered: all three actions refuse a member who may only read applications.
   */
  canReview: boolean;
  /** Where the focus goes as the dialog closes. */
  finalFocus?: React.ComponentProps<typeof DialogContent>["finalFocus"];
}

export function ApplicationDetailDialog({
  application,
  changing,
  emailOwed,
  open,
  onOpenChange,
  onUpdateStatus,
  onGone,
  canReview,
  finalFocus,
}: ApplicationDetailDialogProps) {
  const [activeTab, setActiveTab] = useState<"review" | "interview" | "homeVisit">("review");
  // What the reviewer has entered, or null until they do.
  const [enteredStatus, setEnteredStatus] = useState<ApplicationStatus | null>(null);
  const [enteredNotes, setEnteredNotes] = useState<string | null>(null);
  const [applicantMessage, setApplicantMessage] = useState("");
  // The status and notes the reviewer began from, held from their first entry, or from opening the
  // Schedule tab. Until then the fields follow the board's list; after it, a list that moved
  // underneath must not be saved over unread (#364). A refusal, which shows the stored values, moves
  // it on.
  const [heldSeen, setHeldSeen] = useState<SeenApplication | null>(null);
  // What a refusal said is stored now.
  const [storedNow, setStoredNow] = useState<SeenApplication | null>(null);
  const [notifyApplicant, setNotifyApplicant] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Interview Scheduling State
  const [interviewDate, setInterviewDate] = useState("");
  const [interviewTime, setInterviewTime] = useState("14:00");
  const [meetingType, setMeetingType] = useState<"in_person" | "video_call">("in_person");
  const [location, setLocation] = useState(DEFAULT_MEETING_LOCATION);
  const [interviewNotes, setInterviewNotes] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [saving, setSaving] = useState(false);
  // Saved, and about to close by itself.
  const [closing, setClosing] = useState(false);

  // Home Visit State
  const [homeVisitDate, setHomeVisitDate] = useState("");
  const [homeVisitTime, setHomeVisitTime] = useState("10:00");
  const [recordingHomeVisit, setRecordingHomeVisit] = useState(false);

  // The form resets when a different application opens, or the dialog reopens: not when the
  // server's copy of the open application changes underneath it. `application` follows the
  // board's list, which moves while a request is in flight and again when it settles, and a
  // reset then would wipe the answer the dialog is about to report.
  const [prevKey, setPrevKey] = useState<string | null>(null);
  const currentKey = application && open ? application.id : null;

  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (application) {
      setClosing(false);
      setEnteredStatus(null);
      setEnteredNotes(null);
      setHeldSeen(null);
      setStoredNow(null);
      setApplicantMessage("");
      setNotifyApplicant(true);
      setInterviewTime("14:00");
      setMeetingType("in_person");
      setLocation(DEFAULT_MEETING_LOCATION);
      setInterviewNotes("");
      setErrorMessage(null);
      setSuccessMessage(null);
      setActiveTab("review");

      // Default next interview date to tomorrow
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      setInterviewDate(localDayString(tomorrow));

      const visit = homeVisitDefault(application.homeVisitAt);
      setHomeVisitDate(visit.date);
      setHomeVisitTime(visit.time);
    }
  }

  // Closing is by hand, or by this timer after a success. It dies with the dialog it was set in,
  // so it cannot close one opened since.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), [currentKey]);

  if (!application) return null;

  // The dialog stays open while a request is in flight: closed, it could report the answer
  // nowhere, and a refused decision would look saved.
  const busy = saving || scheduling || recordingHomeVisit;
  const handleOpenChange = (next: boolean) => {
    if (next || !busy) onOpenChange(next);
  };
  const closeAfter = (ms: number) => {
    setClosing(true);
    closeTimer.current = setTimeout(() => onOpenChange(false), ms);
  };

  const listed: SeenApplication = { status: application.status, adminReviewNotes: application.adminReviewNotes ?? "" };
  const seen = heldSeen ?? listed;
  const status = enteredStatus ?? seen.status;
  const notes = enteredNotes ?? seen.adminReviewNotes;
  /** Called with every entry on the review tab, and on opening the Schedule tab; only the first one holds. */
  const holdSeen = () => setHeldSeen((held) => held ?? listed);
  // An approval closes the animal's other open applications. One that names no animal closes none.
  const approving = status === "APPROVED" && seen.status !== "APPROVED" && !!application.petId;
  const hasUnsavedNotes = notes !== seen.adminReviewNotes;
  const unsaved = [
    status !== seen.status && "the status",
    hasUnsavedNotes && "the review notes",
    applicantMessage.trim() !== "" && "the message to the applicant",
  ].filter((name) => name !== false);

  const trackingUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/applications/track?ref=${encodeURIComponent(
          application.id
        )}&email=${encodeURIComponent(application.email)}`
      : `/applications/track?ref=${application.id}&email=${application.email}`;

  const handleCopyTrackingLink = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(trackingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 3000);
    }
  };

  const cleanPhone = (application.phone || "").replace(/[^0-9]/g, "");
  const waPhone = cleanPhone.startsWith("0") ? `60${cleanPhone.slice(1)}` : cleanPhone;
  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(
    `Hi ${application.applicantName}, this is Hope for Strays regarding your adoption application for ${application.petName} (Ref: ${application.id}). You can track your status live at: ${trackingUrl}`
  )}`;

  const clearAnswer = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setStoredNow(null);
  };

  /**
   * Shows a refusal, keeping everything typed. An entry put back to what was seen is no change, so it
   * follows the stored value: kept, the next save would send it over the colleague's.
   */
  const showRefusal = ({ error, gone, stored }: Omit<Partial<ApplicationChangeRefusal>, "success">, fallback: string) => {
    if (gone) return onGone(application);
    setErrorMessage(error || fallback);
    if (stored) {
      if (enteredStatus === seen.status) setEnteredStatus(null);
      if (enteredNotes === seen.adminReviewNotes) setEnteredNotes(null);
      setStoredNow(stored);
      setHeldSeen(stored);
    }
  };

  const handleSave = async () => {
    clearAnswer();
    setSaving(true);
    let nothingToEmail = false;
    try {
      const result = await onUpdateStatus(application.id, {
        status,
        // Only what the reviewer changed, so notes left alone keep the stored ones.
        notes: hasUnsavedNotes ? notes : undefined,
        seen,
        notifyApplicant,
        applicantMessage: notifyApplicant ? applicantMessage : undefined,
      });
      if (!result.success) {
        showRefusal(result, "Failed to update status.");
        return;
      }
      nothingToEmail = !!result.nothingToEmail;
    } finally {
      setSaving(false);
    }
    if (nothingToEmail) {
      // The box was ticked, so the reviewer may expect an email: open long enough to read this.
      setSuccessMessage(
        "Application review saved. No email was sent, because the status did not change and you wrote no message to the applicant."
      );
      closeAfter(5000);
      return;
    }
    setSuccessMessage("Application review saved successfully!");
    closeAfter(600);
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAnswer();

    if (!interviewDate || !interviewTime || !location.trim()) {
      setErrorMessage("Please complete all required date, time, and location fields.");
      return;
    }

    setScheduling(true);
    try {
      const res = await scheduleApplicationInterview({
        applicationId: application.id,
        interviewDate,
        interviewTime,
        meetingType,
        location,
        coordinatorNotes: interviewNotes,
        notifyApplicant,
        seen: { status: seen.status },
      });

      if (!res.success) {
        showRefusal(res, "Failed to schedule interview.");
      } else {
        setSuccessMessage(
          notifyApplicant
            ? "Meet & Greet scheduled! Confirmation email dispatched."
            : "Meet & Greet scheduled. No email was sent."
        );
        // The server has already written the status and the meeting's notes, and the board
        // shows them from its refreshed list. A status save here would be a second write.
        setEnteredStatus(null);
        setEnteredNotes(null);
        setApplicantMessage("");
        setHeldSeen(null);
        closeAfter(800);
      }
    } catch (err) {
      console.warn("Scheduling got no answer:", err);
      setErrorMessage(LOST_ANSWER_MESSAGE);
    } finally {
      setScheduling(false);
    }
  };

  /**
   * Records the pre-adoption home visit, which lights the fourth step of the applicant's
   * tracking portal (#58). A milestone, not a decision: the status is left as it is.
   */
  const handleRecordHomeVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAnswer();

    if (!homeVisitDate || !homeVisitTime) {
      setErrorMessage("Please enter the date and time of the home visit.");
      return;
    }

    const visitAt = combineInterviewDateTime(homeVisitDate, homeVisitTime);
    if (visitAt && isAfterNowAtTheShelter(visitAt)) {
      setErrorMessage(HOME_VISIT_NOT_YET_MESSAGE);
      return;
    }

    setRecordingHomeVisit(true);
    try {
      const res = await recordApplicationHomeVisit({
        applicationId: application.id,
        homeVisitDate,
        homeVisitTime,
      });

      if (!res.success) {
        showRefusal(res, "Failed to record the home visit.");
      } else {
        setSuccessMessage("Home visit recorded.");
        // Left open: a visit saves nothing from the other tabs, which may hold unsaved work.
      }
    } catch (err) {
      console.warn("Recording a home visit got no answer:", err);
      setErrorMessage(LOST_VISIT_MESSAGE);
    } finally {
      setRecordingHomeVisit(false);
    }
  };

  const recordedHomeVisit = application.homeVisitAt ? splitInterviewDateTime(application.homeVisitAt) : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={finalFocus} className="sm:max-w-2xl max-h-[92vh] overflow-y-auto p-6 sm:p-8">
        <DialogHeader className="mb-4 border-b border-border pb-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center sm:pr-12">
            <div>
              <DialogTitle className="font-heading text-2xl font-bold">
                Application for {application.petName}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                Submitted on {application.createdAt} by {application.applicantName} (Ref:{" "}
                <code className="font-mono font-semibold text-foreground">{application.id}</code>)
              </DialogDescription>
            </div>

            {/* Quick Actions Header: Copy Link & WhatsApp */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyTrackingLink}
                className="gap-1.5 px-2.5"
                title="Copy public tracking link for applicant"
              >
                {copiedLink ? (
                  <>
                    <Check className="size-3.5 text-success-text" aria-hidden="true" /> Copied Link
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" aria-hidden="true" /> Copy Tracking Link
                  </>
                )}
              </Button>

              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-control bg-success-solid px-3 text-sm font-semibold text-success-on-solid shadow-brand-xs transition-opacity hover:opacity-90"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" /> WhatsApp
              </a>
            </div>
          </div>
        </DialogHeader>

        {errorMessage && (
          <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <XCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {storedNow && (
          <section
            aria-label="What is stored now"
            className="space-y-1.5 rounded-sm border border-border bg-muted/40 p-3 text-xs text-foreground"
          >
            <p>
              <strong>Status now:</strong> {getApplicationStatusPresentation(storedNow.status).label}
            </p>
            <p className="whitespace-pre-wrap wrap-anywhere">
              <strong>Review notes now:</strong> {storedNow.adminReviewNotes || "None"}
            </p>
            {hasUnsavedNotes && (
              <p className="text-muted-foreground">Saving a decision replaces these notes with the ones you typed.</p>
            )}
          </section>
        )}

        {successMessage && (
          <div role="status" className="tone-soft tone-success flex items-center gap-2 rounded-md border p-3 text-xs">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        <div className="min-w-0 space-y-6">
          {/* 1. Applicant Contact Info */}
          <div className="space-y-2.5 rounded-sm bg-background p-4 text-xs ring-1 ring-border">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <User className="size-3.5" aria-hidden="true" /> Applicant Profile
            </h3>
            <div className="grid grid-cols-1 gap-3 text-xs text-muted-foreground sm:grid-cols-2">
              <div>
                <span className="font-medium text-foreground">Name: </span>
                <span>{application.applicantName}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Phone className="size-3 text-foreground" aria-hidden="true" />
                <a href={`tel:${application.phone}`} className="font-mono text-foreground hover:underline">
                  {application.phone}
                </a>
              </div>
              <div className="flex items-center gap-1.5">
                <Mail className="size-3 text-foreground" aria-hidden="true" />
                <a href={`mailto:${application.email}`} className="wrap-anywhere text-foreground hover:underline">
                  {application.email}
                </a>
              </div>
              <div className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 size-3 shrink-0 text-foreground" aria-hidden="true" />
                <span>{application.address}</span>
              </div>
            </div>
          </div>

          {/* 2. Living Situation & Experience */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2 rounded-sm bg-background p-4 text-xs ring-1 ring-border">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Home className="size-3.5" aria-hidden="true" /> Residence
              </h3>
              <p><strong className="text-foreground">Housing:</strong> {application.housingType.replace(/_/g, " ")}</p>
              <p><strong className="text-foreground">Fenced Gate/Yard:</strong> {application.hasFencedYard.replace(/_/g, " ")}</p>
            </div>

            <div className="space-y-2 rounded-sm bg-background p-4 text-xs ring-1 ring-border">
              <h3 className="text-sm font-semibold text-foreground">
                Pet Experience
              </h3>
              <p><strong className="text-foreground">Experience:</strong> {application.householdExperience}</p>
              <p><strong className="text-foreground">Current Pets:</strong> {application.currentPets}</p>
              {application.currentPetDetails && (
                <p className="text-muted-foreground italic">&ldquo;{application.currentPetDetails}&rdquo;</p>
              )}
            </div>
          </div>

          {/* Applicant Statement */}
          {application.applicantNotes && (
            <div className="space-y-1 rounded-sm bg-muted/30 p-4 text-xs">
              <span className="text-sm font-semibold text-foreground">Applicant Statement:</span>
              <p className="text-muted-foreground leading-relaxed italic">
                &ldquo;{application.applicantNotes}&rdquo;
              </p>
            </div>
          )}

          {!canReview && (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                You can read this application. Recording a decision, scheduling a meet and
                greet or recording a home visit needs the {REVIEWER_ROLES} role.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="shrink-0"
              >
                Close
              </Button>
            </div>
          )}

          {/* One switch for every control, from a submit until the answer, or the close after it: what
              is typed or sent in between would be lost with the dialog. */}
          {canReview && (
          <fieldset disabled={busy || closing || changing} className="min-w-0 space-y-6">
          {/* Tab Navigation */}
          <div className="flex gap-4 overflow-x-auto border-b border-border pt-2">
            <button
              type="button"
              onClick={() => setActiveTab("review")}
              className={`whitespace-nowrap border-b-2 px-2 pt-1.5 pb-2 text-sm font-semibold transition-colors focus-visible:-outline-offset-2 ${
                activeTab === "review"
                  ? "border-primary-ink text-primary-ink"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Review & Decision
            </button>
            <button
              type="button"
              onClick={() => {
                // That tab does not show the status, so one that moves underneath would go unseen.
                holdSeen();
                setActiveTab("interview");
              }}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pt-1.5 pb-2 text-sm font-semibold transition-colors focus-visible:-outline-offset-2 ${
                activeTab === "interview"
                  ? "border-primary-ink text-primary-ink"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="size-3.5" aria-hidden="true" />
              Schedule Meet & Greet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("homeVisit")}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pt-1.5 pb-2 text-sm font-semibold transition-colors focus-visible:-outline-offset-2 ${
                activeTab === "homeVisit"
                  ? "border-primary-ink text-primary-ink"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <House className="size-3.5" aria-hidden="true" />
              Home Visit
            </button>
          </div>

          {/* Tab 1: Review & Decision */}
          {activeTab === "review" && (
            <div className="space-y-4">
              
              {/* Quick 1-Click Status Selection Pills */}
              <div className="space-y-1.5">
                <Label>Application Status</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {APPLICATION_STATUS_SEQUENCE.map((option) => {
                    const presentation = getApplicationStatusPresentation(option);
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          holdSeen();
                          setEnteredStatus(option);
                        }}
                        aria-pressed={status === option}
                        className={`rounded-sm border px-3 py-2 text-xs font-semibold transition ${
                          status === option
                            ? presentation.pillClass
                            : "bg-background border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {presentation.actionLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* The reviewers' own notes: stored, and never sent to the applicant (owner's decision
                  on PR #334, 2026-12-18). What the applicant reads is the message box below. */}
              <div className="space-y-1.5">
                <Label htmlFor="app-notes">Internal Review Notes (Never Sent to Applicant)</Label>
                <Textarea
                  id="app-notes"
                  rows={3}
                  placeholder="Housing verification, reference calls, concerns for the review team..."
                  value={notes}
                  onChange={(e) => {
                    holdSeen();
                    setEnteredNotes(e.target.value);
                  }}
                />
              </div>

              {/* Email dispatch toggle */}
              <div className="flex items-center gap-2 rounded-sm border border-border bg-muted/40 p-3 text-xs">
                <input
                  id="notify-applicant"
                  type="checkbox"
                  checked={notifyApplicant}
                  onChange={(e) => setNotifyApplicant(e.target.checked)}
                  aria-describedby="notify-applicant-hint"
                  className="size-4 rounded border-input text-primary-ink focus:ring-primary"
                />
                <Label htmlFor="notify-applicant" className="font-medium cursor-pointer gap-1.5">
                  <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 wrap-anywhere">
                    Dispatch automated status update email with live tracking link to <strong>{application.email}</strong>
                  </span>
                </Label>
              </div>
              <p id="notify-applicant-hint" className="text-xs text-muted-foreground">
                {emailOwed
                  ? "The last decision was not emailed. With this box ticked, saving will send it, with any message you write below."
                  : "Sent only when the status changes or you write a message below."}
                {approving &&
                  ` Approving also closes every other open application for ${application.petName}. With this box ticked, those applicants are emailed that they were not successful, without your message; unticked, nobody is emailed.`}
              </p>

              <div className="space-y-1.5">
                <Label htmlFor="applicant-message">Message to the Applicant (Emailed, Kept in the Audit Log)</Label>
                <Textarea
                  id="applicant-message"
                  rows={2}
                  maxLength={2000}
                  disabled={!notifyApplicant}
                  placeholder="Optional. Added to the status update email, with a copy in the audit log."
                  value={applicantMessage}
                  onChange={(e) => {
                    holdSeen();
                    setApplicantMessage(e.target.value);
                  }}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  className="px-6"
                >
                  {saving ? "Saving..." : "Save Decision"}
                </Button>
              </div>
            </div>
          )}

          {/* Tab 2: Schedule Meet & Greet */}
          {activeTab === "interview" && (
            <form onSubmit={handleScheduleInterview} className="space-y-4">
              <div className="tone-soft tone-info rounded-sm border p-3 text-xs">
                Scheduling a Meet & Greet moves a submitted application to <strong>Under Review</strong> (any other status stays as it is) and adds the session to the applicant&apos;s live tracking dashboard. The invitation email goes out only if the box below is ticked.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="interviewDate">Appointment Date *</Label>
                  <Input
                    id="interviewDate"
                    type="date"
                    value={interviewDate}
                    onChange={(e) => setInterviewDate(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interviewTime">Time Slot *</Label>
                  <Input
                    id="interviewTime"
                    type="time"
                    value={interviewTime}
                    onChange={(e) => setInterviewTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="meetingType">Interaction Format *</Label>
                  <select
                    id="meetingType"
                    value={meetingType}
                    onChange={(e) => setMeetingType(e.target.value as "in_person" | "video_call")}
                    className={adminFieldSelectClass}
                  >
                    <option value="in_person">In-Person Shelter Visit (Petaling Jaya)</option>
                    <option value="video_call">Virtual Video Call (Google Meet / Zoom)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="location">Sanctuary Address or Video Link *</Label>
                  <Input
                    id="location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Hope for Strays Sanctuary or https://meet.google.com/..."
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="interviewNotes">Coordinator Instructions (Sent Only in the Invitation Email)</Label>
                <Textarea
                  id="interviewNotes"
                  rows={2}
                  value={interviewNotes}
                  onChange={(e) => setInterviewNotes(e.target.value)}
                  placeholder="e.g. Please bring existing dog for outdoor socialization, arrive 10 minutes early..."
                />
              </div>

              <div className="flex items-center gap-2 rounded-sm border border-border bg-muted/40 p-3 text-xs">
                <input
                  id="notify-interview"
                  type="checkbox"
                  checked={notifyApplicant}
                  onChange={(e) => setNotifyApplicant(e.target.checked)}
                  className="size-4 rounded border-input text-primary-ink focus:ring-primary"
                />
                <Label htmlFor="notify-interview" className="font-medium cursor-pointer gap-1.5">
                  <Send className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 wrap-anywhere">
                    Dispatch calendar invitation email with location details to <strong>{application.email}</strong>
                  </span>
                </Label>
              </div>

              {/* Scheduling adds the meeting to the stored notes and closes the dialog. Kept open, the
                  next save would write the text typed before the meeting over it (#362). */}
              {unsaved.length > 0 && (
                <p role="status" className="tone-soft tone-warning rounded-sm border p-3 text-xs">
                  What you entered on the Review &amp; Decision tab is not saved, and scheduling will discard{" "}
                  {new Intl.ListFormat("en").format(unsaved)}. To keep what you entered, save it there first.
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="gap-1.5 px-6"
                >
                  {scheduling ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Scheduling...
                    </>
                  ) : (
                    <>
                      <Calendar className="size-3.5" aria-hidden="true" /> Confirm Meet & Greet
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}

          {/* Tab 3: Record Home Visit */}
          {activeTab === "homeVisit" && (
            <form onSubmit={handleRecordHomeVisit} className="space-y-4">
              <div className="tone-soft tone-info rounded-sm border p-3 text-xs">
                Record the pre-adoption home visit once it has taken place. It lights the
                <strong> Home Visit</strong> step on the applicant&apos;s live tracking page; the
                application&apos;s status stays as it is, and no email is sent.
              </div>

              {recordedHomeVisit && (
                <p className="text-xs text-muted-foreground">
                  Home visit on record: <strong className="text-foreground">{recordedHomeVisit.date}</strong> at{" "}
                  <strong className="text-foreground">{recordedHomeVisit.time}</strong>. Saving again replaces it.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="homeVisitDate">Visit Date *</Label>
                  <Input
                    id="homeVisitDate"
                    type="date"
                    value={homeVisitDate}
                    onChange={(e) => setHomeVisitDate(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="homeVisitTime">Visit Time *</Label>
                  <Input
                    id="homeVisitTime"
                    type="time"
                    value={homeVisitTime}
                    onChange={(e) => setHomeVisitTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="gap-1.5 px-6"
                >
                  {recordingHomeVisit ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Recording...
                    </>
                  ) : (
                    <>
                      <House className="size-3.5" aria-hidden="true" /> Record Home Visit
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
          </fieldset>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
