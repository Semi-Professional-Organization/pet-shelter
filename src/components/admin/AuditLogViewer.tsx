"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { AdminToolbar } from "@/components/admin/AdminPrimitives";
import { 
  ShieldCheck, 
  RotateCw, 
  Clock, 
  User, 
  FileText, 
  AlertCircle, 
  Search,
  Download,
  Receipt,
  CheckCircle2,
  HeartHandshake,
  Settings,
  Layers,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAuditLogController, type AuditTabFilter, type ExportNotice } from "@/hooks/useAuditLogController";
import { cn } from "@/lib/utils";
import {
  auditDetails,
  isReceiptAuditRow,
  resolveAuditAmountMYR,
} from "@/lib/domain/receiptAuditRow";

const EXPORT_NOTICE_TONE: Record<ExportNotice["tone"], string> = {
  success: "tone-success",
  warning: "tone-warning",
  danger: "tone-danger",
};

export function AuditLogViewer() {
  const { state, handlers } = useAuditLogController();
  const { filteredLogs, counts, activeTab, isLoading, error, filter, exportNotice, isExporting } =
    state;
  const { setFilter, setActiveTab, loadLogs, handleExportReceiptsCsv, handleExportAuditTrailCsv } = handlers;

  const tabs: { id: AuditTabFilter; label: string; icon: LucideIcon; count: number }[] = [
    { id: "all", label: "All Audit Records", icon: Layers, count: counts.all },
    { id: "receipts", label: "Donations", icon: Receipt, count: counts.receipts },
    { id: "adoptions", label: "Adoptions & Pets", icon: HeartHandshake, count: counts.adoptions },
    { id: "system", label: "Auth & Security", icon: Settings, count: counts.system },
  ];

  return (
    <div className="space-y-6">
      <AdminToolbar>
        <div className="flex items-center gap-3">
          <IconTile className="bg-success-solid text-success-on-solid">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </IconTile>
          <div>
            <h2 className="text-base font-bold text-foreground">Immutable Audit & Security Trail</h2>
            <p className="text-xs text-muted-foreground">
              Append-only ledger of staff mutations, reconciled donations, and account activity.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 1-Click donation records CSV export */}
          <Button
            variant="outline"
            size="xs"
            onClick={handleExportReceiptsCsv}
            // The export is a server round trip now. Without this, a second click
            // clears the notice the first one set -- including the truncation
            // warning that deliberately does not auto-dismiss.
            disabled={isLoading || isExporting}
            className="text-xs gap-1.5 font-semibold tone-soft tone-success hover:bg-success-surface"
            title="Export reconciled donations from the donation ledger"
          >
            <Receipt className="size-3.5" />
            <span>Export Donations CSV</span>
            {counts.receipts > 0 && (
              <span className="rounded-sm bg-success-solid px-1.5 py-0.5 text-2xs font-bold text-success-on-solid">
                {counts.receipts}
              </span>
            )}
          </Button>

          {/* 1-Click full audit trail CSV export */}
          <Button
            variant="outline"
            size="xs"
            onClick={handleExportAuditTrailCsv}
            disabled={isLoading}
            className="text-xs gap-1.5 font-semibold"
            title="Export the immutable audit trail"
          >
            <Download className="size-3.5" />
            Export Audit Trail
          </Button>

          {/* Refresh Button */}
          <Button
            variant="outline"
            size="xs"
            onClick={loadLogs}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RotateCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </AdminToolbar>

      {/* Export Status Notification */}
      {/* Always mounted: a screen reader announces text put into a live region it already knows. */}
      <div role="status" className={exportNotice ? undefined : "sr-only"}>
        {exportNotice && (
          <div
            className={cn(
              "tone-soft flex items-center gap-2 rounded-md border p-3 text-xs animate-in fade-in-50",
              EXPORT_NOTICE_TONE[exportNotice.tone]
            )}
          >
            {exportNotice.tone === "success" ? (
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{exportNotice.text}</span>
          </div>
        )}
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 border-b border-border pb-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-foreground bg-foreground font-bold text-background"
                    : "border-border bg-background text-foreground hover:bg-muted/50"
                }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`ml-1 rounded-sm px-1.5 py-0.5 font-mono text-2xs font-bold ${
                    isActive ? "bg-background text-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            placeholder="Filter by action, staff email, entity ID, donation record number, donor name..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="pl-9 text-xs sm:text-sm"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Logs Table */}
      <Card size="none">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground space-y-2">
            <FileText className="size-8 mx-auto opacity-40" />
            <p className="text-sm font-semibold">No audit records found.</p>
            <p className="text-xs">Staff actions, donations, and approvals will appear here as records are recorded.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="p-3.5 sm:p-4">Timestamp</th>
                  <th className="p-3.5 sm:p-4">Actor & Role</th>
                  <th className="p-3.5 sm:p-4">Action Event</th>
                  <th className="p-3.5 sm:p-4">Entity & ID</th>
                  <th className="p-3.5 sm:p-4">Details / Snapshot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLogs.map((log) => {
                  const isDonation = isReceiptAuditRow(log);

                  const details = auditDetails(log);
                  const donationAmountMYR = resolveAuditAmountMYR(details);

                  return (
                    <tr key={log.id} className={`hover:bg-muted/20 transition-colors ${isDonation ? "bg-success-surface" : ""}`}>
                      <td className="whitespace-nowrap p-3.5 font-mono text-2xs text-muted-foreground sm:p-4">
                        <div className="flex items-center gap-1.5">
                          <Clock className="size-3 text-foreground" />
                          <span>{new Date(log.createdAt).toLocaleTimeString()}</span>
                        </div>
                        <span className="text-2xs text-muted-foreground">{new Date(log.createdAt).toLocaleDateString()}</span>
                      </td>

                      <td className="whitespace-nowrap p-3.5 sm:p-4">
                        <div className="font-semibold text-foreground flex items-center gap-1">
                          <User className="size-3 text-muted-foreground" />
                          {log.actorEmail}
                        </div>
                        <span className={`mt-0.5 inline-block rounded-sm border px-1.5 py-0.5 text-2xs font-bold uppercase tracking-wider ${
                          isDonation
                            ? "tone-soft tone-panel-strong tone-success"
                            : "bg-muted border-border"
                        }`}>
                          {log.actorRole}
                        </span>
                      </td>

                      <td className="whitespace-nowrap p-3.5 sm:p-4">
                        <span className={`rounded-sm border px-2 py-0.5 font-mono text-xs font-bold ${
                          isDonation
                            ? "tone-soft tone-panel-strong tone-success"
                            : "border-border bg-primary-panel text-primary-ink"
                        }`}>
                          {log.action}
                        </span>
                        {isDonation && donationAmountMYR !== undefined && (
                          <span className="mt-1 block font-mono text-2xs font-bold text-success-text">
                            RM {donationAmountMYR.toFixed(2)}
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap p-3.5 font-mono text-xs text-foreground sm:p-4">
                        <div>
                          <span className="text-muted-foreground">{log.entity}: </span>
                          <strong className="text-foreground">{log.entityId}</strong>
                        </div>
                        {isDonation && details.donorName ? (
                          <span className="block text-2xs text-muted-foreground font-sans font-medium">
                            Donor: {String(details.donorName)}
                          </span>
                        ) : null}
                      </td>

                      <td className="max-w-xs truncate p-3.5 font-mono text-2xs text-muted-foreground sm:p-4">
                        {log.details ? (
                          <pre className="max-h-24 overflow-x-auto whitespace-pre-wrap rounded-sm border border-border bg-muted/50 p-1.5 text-2xs">
                            {JSON.stringify(log.details, null, 2)}
                          </pre>
                        ) : (
                          <span className="text-muted-foreground italic">No extra metadata</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
