"use client";

import { useState, useMemo, useOptimistic, startTransition } from "react";
import { SortingState } from "@tanstack/react-table";
import { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";
import type { ApplicantsClosedByApproval, UpdateApplicationStatusResult } from "@/lib/validations/application";
import { exportApplicationsToCsv } from "@/lib/presentation/exportCsv";
import {
  updateApplicationStatus as serverUpdateStatus,
  deleteApplication as serverDeleteApplication,
} from "@/actions/applications";

/** One change shown on the board while its request is in flight. */
type BoardChange =
  | { id: string; patch: Partial<AdoptionApplicationRecord> }
  | { id: string; remove: true };

/**
 * Every overlay already built, by the rows it was built on and the change it shows.
 *
 * `useOptimistic` runs `applyBoardChange` again on every render while a change is in flight, and
 * React hands it the same rows and the same change object each time. Without this the overlay was
 * a new array on each of those renders. TanStack Table resets its page index whenever `data` is a
 * new array, and the reset is a state update, so it rendered the board again: the page froze in
 * that loop the moment a reviewer saved a decision or confirmed a delete. TanStack's own rule is
 * that `data` keeps its reference until its rows change; this keeps it.
 */
const overlays = new WeakMap<AdoptionApplicationRecord[], WeakMap<BoardChange, AdoptionApplicationRecord[]>>();

function applyBoardChange(
  rows: AdoptionApplicationRecord[],
  change: BoardChange
): AdoptionApplicationRecord[] {
  let byChange = overlays.get(rows);
  if (!byChange) {
    byChange = new WeakMap();
    overlays.set(rows, byChange);
  }
  let shown = byChange.get(change);
  if (!shown) {
    shown =
      "remove" in change
        ? rows.filter((app) => app.id !== change.id)
        : rows.map((app) => (app.id === change.id ? { ...app, ...change.patch } : app));
    byChange.set(change, shown);
  }
  return shown;
}

/** What the board says of the applicants an approval turned down (#387). */
function describeClosed(
  approved: AdoptionApplicationRecord,
  { applicants, emailed, ownDuplicates = [] }: ApplicantsClosedByApproval
): string {
  const total = applicants.length + ownDuplicates.length;
  const count = `${total} other application${total === 1 ? "" : "s"}`;
  // A repeated name may be one person or two, so it carries its number of applications.
  const perName = new Map<string, number>();
  for (const { applicantName } of applicants) perName.set(applicantName, (perName.get(applicantName) ?? 0) + 1);
  const names = new Intl.ListFormat("en").format(
    [...perName].map(([name, times]) => (times === 1 ? name : `${name} (${times} applications)`))
  );
  const sentences = [
    `Approving ${approved.applicantName} closed ${count} for ${approved.petName}${names ? `: ${names}` : ""}.`,
  ];
  if (names) {
    sentences.push(
      emailed
        ? "Each applicant is being emailed that they were not successful. The audit log lists each email once it is sent."
        : "They were not emailed with this approval. To email one, open their application and save it with the email box ticked."
    );
  }
  if (ownDuplicates.length > 0) {
    const several = `${ownDuplicates.length} of them were`;
    const which = total === 1 ? "It was" : ownDuplicates.length === 1 ? "One of them was" : several;
    sentences.push(`${which} ${approved.applicantName}'s own, closed without an email.`);
  }
  return sentences.join(" ");
}

/**
 * State and handlers for the applications board, over the server's applications.
 *
 * **The server's list is the board's state, after every change as before the first.** Each
 * action here calls `revalidatePath("/admin/applications")`, which in a Server Function sends
 * the page's fresh render with the answer, so `initialApplications` is the server's list again
 * once a request it accepted settles; a refusal sends no list, and leaves the one before it. A change shows at once as an optimistic overlay on that list, for its
 * own row (`useOptimistic`); then the overlay falls away and the server's rows show.
 *
 * ceiling: React ends all pending async transitions together, so a refused change stays on
 * screen, under its error, until every other change in flight has settled. If that wait is ever
 * long enough to mislead, drop the refused overlay by hand.
 *
 * It used to keep a copy of its own after the first change and ignore every list the server
 * sent afterwards, so what the server did as a consequence of a decision never appeared:
 * approving one application closes the animal's other open applications, those rows went on
 * showing Submitted or Under Review, and a reviewer could reopen one the server had closed.
 * Each handler also restored the whole list from before its request when the request was
 * refused, undoing on screen a second change the server had accepted meanwhile (#169).
 *
 * Decisions go straight to the server, which enforces the status state machine and the
 * reviewer's permission. They used to be checked against the browser's application store
 * first, which held only the bundled samples, so for every real application the check
 * answered "Application not found" and the server was never asked.
 */
export function useApplicationTableController(initialApplications: AdoptionApplicationRecord[]) {
  const [applications, showChange] = useOptimistic(initialApplications, applyBoardChange);

  const [globalFilter, setGlobalFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sorting, setSorting] = useState<SortingState>([]);

  // Modals & Selection. The open application is held by id and read from the server's list, not
  // the overlay: the dialog saves an untouched status as it shows it, and the overlay may still
  // hold one the server refused.
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const activeAppForDetail = activeAppId ? (initialApplications.find((app) => app.id === activeAppId) ?? null) : null;
  // A change to that row has not settled: the overlay's row is not the server's own. Until it does,
  // the server's status may be one the reviewer has already changed, so nothing may be saved over it.
  const isActiveAppChanging =
    activeAppForDetail !== null && applications.find((app) => app.id === activeAppId) !== activeAppForDetail;
  const setActiveAppForDetail = (app: AdoptionApplicationRecord | null) => setActiveAppId(app?.id ?? null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState<AdoptionApplicationRecord | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  // Decisions saved but not emailed, by application id. Apart from `statusError`, which the next
  // change on any row clears: each stands until a later save emails its applicant or it is
  // dismissed, so one applicant's is not lost to another's.
  // ceiling: held in this page only, so a reload loses them. Write the skip to the audit log if
  // that ever leaves an applicant untold.
  const [emailWarnings, setEmailWarnings] = useState<Record<string, string | undefined>>({});
  // The same decisions, until a save emails the applicant: dismissing the warning hides it but
  // tells nobody. Sent with the next save, whose status is already stored (#361).
  // ceiling: held in this page, without the message typed for the skipped email (the dialog's hint
  // asks for it again). A reload forgets it, and an email another reviewer sends meanwhile does not
  // clear it, so that applicant can be told twice. Record the skip on the server if either bites.
  const [emailsOwed, setEmailsOwed] = useState<Record<string, boolean>>({});

  // Who each approval closed, by the approved application's id, until dismissed. Kept as text: the
  // board's own rows change under it.
  const [closedNotices, setClosedNotices] = useState<Array<{ id: string; petName: string; text: string }>>([]);

  const filteredData = useMemo(() => {
    return applications.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (globalFilter.trim() !== "") {
        const q = globalFilter.toLowerCase();
        const matchApplicant = app.applicantName.toLowerCase().includes(q);
        const matchPet = app.petName.toLowerCase().includes(q);
        const matchEmail = app.email.toLowerCase().includes(q);
        if (!matchApplicant && !matchPet && !matchEmail) return false;
      }
      return true;
    });
  }, [applications, statusFilter, globalFilter]);

  /**
   * Shows `change` while `write` runs, inside a transition so the overlay lasts until the
   * server's fresh list has arrived. Resolves with the server's answer. A throw is caught here
   * rather than left to the transition, which would hand it to the error boundary.
   */
  function runChange<T>(change: BoardChange, write: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      startTransition(async () => {
        showChange(change);
        try {
          resolve(await write());
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  const setEmailWarning = (id: string, warning?: string) =>
    setEmailWarnings((current) => ({ ...current, [id]: warning }));

  /** After a save that emailed the applicant, or should have: with a warning it did not. */
  const recordEmail = (id: string, warning?: string) => {
    setEmailWarning(id, warning);
    setEmailsOwed((current) => ({ ...current, [id]: !!warning }));
  };

  /**
   * Shows who an approval closed. One not emailed is owed the email, so saving that application
   * sends it. One emailed is owed nothing from before, nor is a second application by the approved
   * applicant, whom a rejection would contradict.
   */
  const recordClosed = (id: string, closed?: ApplicantsClosedByApproval) => {
    const approved = initialApplications.find((app) => app.id === id);
    if (!closed || !approved) return;
    const notice = { id, petName: approved.petName, text: describeClosed(approved, closed) };
    setClosedNotices((current) => [...current.filter((other) => other.id !== id), notice]);
    const turnedDown = closed.applicants.map((applicant) => applicant.id);
    const settled = [...(closed.emailed ? turnedDown : []), ...(closed.ownDuplicates ?? [])];
    setEmailsOwed((current) => ({
      ...current,
      ...Object.fromEntries(turnedDown.map((one) => [one, true])),
      ...Object.fromEntries(settled.map((one) => [one, false])),
    }));
    setEmailWarnings((current) => ({ ...current, ...Object.fromEntries(settled.map((one) => [one, undefined])) }));
  };

  const dismissClosedNotice = (id: string) =>
    setClosedNotices((current) => current.filter((notice) => notice.id !== id));

  const handleQuickStatus = (id: string, nextStatus: ApplicationStatus) => {
    setStatusError(null);
    const emailOwed = emailsOwed[id] || undefined;
    runChange({ id, patch: { status: nextStatus } }, () => serverUpdateStatus({ id, status: nextStatus, emailOwed }))
      .then((serverRes) => {
        if (serverRes && !serverRes.success) {
          setStatusError(serverRes.error || "Failed to update application status.");
        } else if (serverRes?.nothingToEmail) {
          // Someone else made this change first. Shown where a refusal is: this board was out of date.
          setStatusError("The application already had that status, so no email was sent.");
        } else {
          recordEmail(id, serverRes?.warning);
        }
        recordClosed(id, serverRes?.closed);
      })
      .catch((err) => {
        console.warn("Background server action sync:", err);
        setStatusError(err instanceof Error ? err.message : "Failed to update application status.");
      });
  };

  /**
   * The decision dialog's save. Applied on screen at once, but the answer is the
   * server's: the dialog waits for it, so a refused transition is reported where it was
   * made rather than after the dialog has said it worked.
   *
   * `notes` are the reviewers' own and are stored; `applicantMessage` is what the decision
   * email tells the applicant, kept only in the audit log. A `warning` comes with a decision
   * that was saved but not emailed, `nothingToEmail` with one that had nothing to tell them.
   */
  const handleUpdateStatusWithNotes = async (
    id: string,
    status: ApplicationStatus,
    notes: string,
    notifyApplicant = true,
    applicantMessage?: string
  ): Promise<UpdateApplicationStatusResult> => {
    setStatusError(null);
    const emailOwed = emailsOwed[id] || undefined;
    try {
      const serverRes = await runChange({ id, patch: { status, adminReviewNotes: notes } }, () =>
        serverUpdateStatus({ id, status, adminReviewNotes: notes, notifyApplicant, applicantMessage, emailOwed })
      );
      if (serverRes && !serverRes.success) {
        return { success: false, error: serverRes.error || "Failed to update application status." };
      }
      // A save that sent no email leaves an earlier warning standing: still nobody was told.
      if (notifyApplicant && !serverRes?.nothingToEmail) recordEmail(id, serverRes?.warning);
      recordClosed(id, serverRes?.closed);
      return { success: true, warning: serverRes?.warning, nothingToEmail: serverRes?.nothingToEmail };
    } catch (err) {
      console.warn("Background server update sync:", err);
      return {
        success: false,
        error: err instanceof Error ? err.message : "Failed to update application status.",
      };
    }
  };

  const confirmDelete = async () => {
    if (!deleteCandidate) return;
    setStatusError(null);
    const candidateId = deleteCandidate.id;
    setDeleteCandidate(null);

    try {
      const res = await runChange({ id: candidateId, remove: true }, () => serverDeleteApplication(candidateId));
      if (res && !res.success) {
        setStatusError(res.error || "Failed to delete application.");
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Failed to delete application.");
    }
  };

  const handleExportCsv = () => {
    exportApplicationsToCsv(filteredData);
  };

  return {
    state: {
      applications,
      filteredData,
      globalFilter,
      statusFilter,
      sorting,
      activeAppForDetail,
      isActiveAppChanging,
      isActiveAppEmailOwed: activeAppId !== null && !!emailsOwed[activeAppId],
      isDetailOpen,
      deleteCandidate,
      statusError,
      emailWarnings,
      closedNotices,
    },
    handlers: {
      setGlobalFilter,
      setStatusFilter,
      setSorting,
      setActiveAppForDetail,
      setIsDetailOpen,
      setDeleteCandidate,
      setStatusError,
      setEmailWarning,
      dismissClosedNotice,
      handleQuickStatus,
      handleUpdateStatusWithNotes,
      confirmDelete,
      handleExportCsv,
    },
  };
}
