"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { fetchAuditLogsAction } from "@/actions/audit";
import { fetchDonationReceiptsAction } from "@/actions/donations";
import { AuditEntry } from "@/lib/domain/auditLog";
import { isReceiptAuditRow } from "@/lib/domain/receiptAuditRow";
import { exportReceiptsToCsv, exportAuditLogsToCsv } from "@/lib/presentation/exportCsv";

export type AuditTabFilter = "all" | "receipts" | "adoptions" | "system";

/** How many of the newest entries the viewer loads, and so the most an audit trail export holds. */
const AUDIT_ENTRIES_LOADED = 250;

/** What an export did. `warning` covers a file that is incomplete, and nothing to export. */
export interface ExportNotice {
  tone: "success" | "warning" | "danger";
  text: string;
  /** Goes away by itself. Not for one that says a file is incomplete or was not made. */
  brief?: true;
}

export function useAuditLogController() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [activeTab, setActiveTab] = useState<AuditTabFilter>("all");
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Tied to the notice on screen, so one export's timer cannot take down the next one's warning.
  useEffect(() => {
    if (!exportNotice?.brief) return;
    const timer = setTimeout(() => setExportNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [exportNotice]);

  const loadLogs = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetchAuditLogsAction(AUDIT_ENTRIES_LOADED);
      if (res.success && res.data) {
        setLogs(res.data);
      } else {
        setError(res.error || "Failed to load audit logs");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error loading audit records";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetchAuditLogsAction(AUDIT_ENTRIES_LOADED);
        if (!ignore) {
          if (res.success && res.data) {
            setLogs(res.data);
          } else {
            setError(res.error || "Failed to load audit logs");
          }
        }
      } catch (err: unknown) {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : "Error loading audit records";
          setError(msg);
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }
    init();
    return () => {
      ignore = true;
    };
  }, []);

  const receiptLogs = useMemo(() => {
    return logs.filter(isReceiptAuditRow);
  }, [logs]);

  const adoptionLogs = useMemo(() => {
    return logs.filter(
      (log) =>
        log.entity === "AdoptionApplication" ||
        (log.action.includes("APPLICATION") && log.entity !== "VolunteerApplication") ||
        log.entity === "Pet"
    );
  }, [logs]);

  const systemLogs = useMemo(() => {
    return logs.filter(
      (log) =>
        log.entity === "ShelterSettings" ||
        log.entity === "Auth" ||
        log.action.includes("AUTH") ||
        log.action.includes("SETTING")
    );
  }, [logs]);

  const filteredLogs = useMemo(() => {
    let base = logs;

    if (activeTab === "receipts") {
      base = receiptLogs;
    } else if (activeTab === "adoptions") {
      base = adoptionLogs;
    } else if (activeTab === "system") {
      base = systemLogs;
    }

    if (!filter.trim()) return base;
    const q = filter.toLowerCase();

    return base.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        (log.entityId && log.entityId.toLowerCase().includes(q)) ||
        (log.details && JSON.stringify(log.details).toLowerCase().includes(q))
    );
  }, [logs, activeTab, receiptLogs, adoptionLogs, systemLogs, filter]);

  /**
   * The donations export reads the donation ledger, not the audit trail.
   *
   * Three ways this export can be incomplete, and all three are announced rather
   * than absorbed. Silence is the defect being fixed here; a wrong number was
   * only ever the symptom.
   *
   *  1. **The ledger is younger than the shelter.** The `Donation` model landed
   *     2026-08-29 and nothing backfilled it, so a receipt issued before then
   *     exists only in `AuditLog`. `receiptLogs` is a lower bound on how many the
   *     audit window knows about; when it exceeds what the ledger returned, this
   *     file is missing older receipts. The comparison can only under-warn — the
   *     audit window is itself capped — never raise a false alarm.
   *  2. **The export caps.** Truncation drops the OLDEST rows, because the ledger
   *     reads `issuedAt desc`. That is the wrong end for annual accounts.
   *  3. **The ledger read failed.** It now throws rather than returning `[]`, so
   *     a refusal or outage cannot arrive disguised as "no donations". A request
   *     the server refused does not end in a downloaded file.
   */
  const handleExportReceiptsCsv = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportNotice(null);

    try {
      const res = await fetchDonationReceiptsAction();

      if (!res.success || !res.data) {
        setExportNotice({
          tone: "danger",
          text: `Could not read the donation ledger: ${res.error ?? "unknown error"}. Nothing was exported.`,
        });
        return;
      }

      const ledger = res.data;
      const auditKnown = receiptLogs.length;

      if (ledger.length === 0) {
        if (auditKnown === 0) {
          setExportNotice({
            tone: "warning",
            text: "No donation records found to export.",
            brief: true,
          });
          return;
        }
        exportReceiptsToCsv(receiptLogs);
        setExportNotice({
          tone: "warning",
          text: `The donation ledger holds no records, so ${auditKnown} record(s) were exported from ` +
            `the audit trail instead. That source is a filter over the ${AUDIT_ENTRIES_LOADED} most recent audit ` +
            `entries of any kind and may be missing older donations. Check it before relying on it.`,
        });
        return;
      }

      exportReceiptsToCsv(ledger);

      if (auditKnown > ledger.length) {
        setExportNotice({
          tone: "warning",
          text: `Exported ${ledger.length} record(s) from the ledger, but the audit trail shows ` +
            `${auditKnown}. Donations recorded before the ledger existed are not in this file. ` +
            `Do not treat it as complete.`,
        });
        return;
      }

      if (res.truncated) {
        setExportNotice({
          tone: "warning",
          text: `Exported the ${ledger.length} most recent record(s); the ledger holds more. ` +
            `Truncation drops the OLDEST records, which is the wrong end for annual accounts. ` +
            `Do not treat this as complete.`,
        });
        return;
      }

      setExportNotice({
        tone: "success",
        text: `Exported ${ledger.length} donation record(s) from the donation ledger.`,
        brief: true,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Export failed";
      setExportNotice({
        tone: "danger",
        text: `Export failed: ${msg}. Nothing was downloaded.`,
      });
    } finally {
      setIsExporting(false);
    }
  }, [receiptLogs, isExporting]);

  const handleExportAuditTrailCsv = useCallback(() => {
    setExportNotice(null);
    const targetLogs = filteredLogs.length > 0 ? filteredLogs : logs;
    if (targetLogs.length === 0) {
      setExportNotice({
        tone: "warning",
        text: "No audit log records available to export.",
        brief: true,
      });
      return;
    }
    exportAuditLogsToCsv(targetLogs);
    // ceiling: a log of exactly this many entries gets the warning too. Have the action report
    // whether it left any out if that ever misleads.
    if (logs.length >= AUDIT_ENTRIES_LOADED) {
      setExportNotice({
        tone: "warning",
        text:
          `Exported ${targetLogs.length} audit log record(s), taken from the ${AUDIT_ENTRIES_LOADED} most recent. ` +
          `Older entries may be missing. Do not treat this as the full audit trail.`,
      });
      return;
    }
    setExportNotice({
      tone: "success",
      text: `Exported ${targetLogs.length} audit log record(s) to CSV.`,
      brief: true,
    });
  }, [filteredLogs, logs]);

  return {
    state: {
      logs,
      filteredLogs,
      activeTab,
      counts: {
        all: logs.length,
        receipts: receiptLogs.length,
        adoptions: adoptionLogs.length,
        system: systemLogs.length,
      },
      receiptLogsCount: receiptLogs.length,
      isLoading,
      error,
      filter,
      exportNotice,
      isExporting,
    },
    handlers: {
      setFilter,
      setActiveTab,
      loadLogs,
      handleExportReceiptsCsv,
      handleExportAuditTrailCsv,
      setExportNotice,
    },
  };
}
