"use client";

import React, { useMemo } from "react";
import { flexRender, useTable } from "@tanstack/react-table";
import { adminTableFeatures, type AdminColumnDef } from "./adminTableFeatures";
import { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";
import { ApplicationDetailDialog } from "@/components/admin/ApplicationDetailDialog";
import {
  AdminPaginationBar,
  AdminToolbar,
  adminSelectClass,
} from "@/components/admin/AdminPrimitives";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Search,
  XCircle,
  Eye,
  Trash2,
  RotateCcw,
  SlidersHorizontal,
  Download,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import { useApplicationTableController } from "@/hooks/useApplicationTableController";
import {
  APPLICATION_STATUS_SEQUENCE,
  buildApplicationStatusFilterOptions,
  getApplicationStatusPresentation,
} from "@/lib/presentation/applicationStatusPresentation";
import { ApplicationStatusIcon } from "@/components/admin/ApplicationStatusIcon";

export function ApplicationDataTable({
  initialApplications,
  canReview,
  canDelete,
}: {
  initialApplications: AdoptionApplicationRecord[];
  /** REVIEW_APPLICATIONS: change a status, record a decision, schedule a meet and greet. */
  canReview: boolean;
  /** DELETE_APPLICATIONS: remove a record. */
  canDelete: boolean;
}) {
  const { state, handlers } = useApplicationTableController(initialApplications);
  const {
    applications,
    filteredData,
    globalFilter,
    statusFilter,
    sorting,
    activeAppForDetail,
    isActiveAppChanging,
    isActiveAppEmailOwed,
    isDetailOpen,
    deleteCandidate,
    statusError,
    emailWarnings,
    closedNotices,
  } = state;
  const {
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
  } = handlers;

  const columns = useMemo<AdminColumnDef<AdoptionApplicationRecord>[]>(
    () => [
      {
        accessorKey: "applicantName",
        header: "Applicant",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div>
              <p className="font-heading text-base font-bold text-foreground">{app.applicantName}</p>
              <p className="text-xs text-muted-foreground">{app.email}</p>
              <p className="text-xs font-mono text-muted-foreground">{app.phone}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "petName",
        header: "Animal Requested",
        cell: ({ row }) => (
          <div>
            <span className="font-heading text-sm font-bold text-foreground">
              {row.original.petName}
            </span>
            {row.original.petBreed && (
              <p className="text-xs text-muted-foreground">{row.original.petBreed}</p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "housingType",
        header: "Housing & Yard",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="text-xs text-foreground capitalize">
              <p className="font-semibold">{app.housingType.replace("_", " ")}</p>
              <p className="text-muted-foreground">Fenced: {app.hasFencedYard}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "createdAt",
        header: "Applied Date",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground font-medium">
            {row.original.createdAt}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const status = getApplicationStatusPresentation(row.original.status);

          return (
            <span className={status.chipClass}>
              <ApplicationStatusIcon tone={status.tone} className="size-3" />
              {status.label}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Review Actions",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="flex items-center gap-1.5 justify-end">
              {canReview && (
                <select
                  value={app.status}
                  onChange={(e) => handleQuickStatus(app.id, e.target.value as ApplicationStatus)}
                  className="rounded-md border border-input bg-work-ground px-2 py-1 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
                  aria-label={`Change status for application from ${app.applicantName}`}
                >
                  {APPLICATION_STATUS_SEQUENCE.map((status) => (
                    <option key={status} value={status}>
                      {getApplicationStatusPresentation(status).label}
                    </option>
                  ))}
                </select>
              )}

              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setActiveAppForDetail(app);
                  setIsDetailOpen(true);
                }}
                className="text-xs font-medium gap-1"
                title="View full questionnaire"
              >
                <Eye className="size-3" /> View
              </Button>

              {canDelete && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setDeleteCandidate(app)}
                  className="text-xs text-destructive hover:text-destructive"
                  title="Archive / Delete application"
                >
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [canReview, canDelete, handleQuickStatus, setActiveAppForDetail, setIsDetailOpen, setDeleteCandidate]
  );

  const table = useTable({
    features: adminTableFeatures,
    data: filteredData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    initialState: {
      pagination: { pageIndex: 0, pageSize: 8 },
    },
  });

  return (
    <div className="space-y-6">
      {statusError && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <XCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{statusError}</span>
          </div>
          <Button variant="ghost" size="xs" onClick={() => setStatusError(null)} className="text-xs">
            Dismiss
          </Button>
        </div>
      )}

      {applications
        .filter((app) => emailWarnings[app.id])
        .map((app) => (
          <div
            key={app.id}
            role="alert"
            className="tone-soft tone-warning flex items-center justify-between gap-2 rounded-md border p-3.5 text-xs"
          >
            <span>{`${app.applicantName}: ${emailWarnings[app.id]}`}</span>
            <Button
              variant="ghost"
              size="xs"
              aria-label={`Dismiss the warning for ${app.applicantName}`}
              onClick={() => setEmailWarning(app.id)}
              className="text-xs"
            >
              Dismiss
            </Button>
          </div>
        ))}

      {/* Always mounted: a screen reader announces text put into a live region it already knows. */}
      <div role="status" className={closedNotices.length > 0 ? "space-y-3" : "sr-only"}>
        {closedNotices.map((notice) => (
          <div
            key={notice.id}
            className="tone-soft tone-info flex items-center justify-between gap-2 rounded-md border p-3.5 text-xs"
          >
            <span>{notice.text}</span>
            <Button
              variant="ghost"
              size="xs"
              aria-label={`Dismiss the notice about closed applications for ${notice.petName}`}
              onClick={() => dismissClosedNotice(notice.id)}
              className="text-xs"
            >
              Dismiss
            </Button>
          </div>
        ))}
      </div>

      {/* Top Toolbar */}
      <AdminToolbar>
        {/* Search & Status Filter */}
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="Search applicant or pet..."
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="pl-9 text-xs sm:text-sm py-2"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-app-status" className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
              Status:
            </label>
            <select
              id="filter-app-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={adminSelectClass}
            >
              <option value="all">All Applications ({applications.length})</option>
              {buildApplicationStatusFilterOptions(applications).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
          </div>

          {(globalFilter || statusFilter !== "all") && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setGlobalFilter("");
                setStatusFilter("all");
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3 mr-1" aria-hidden="true" /> Reset
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="xs"
            onClick={handleExportCsv}
            title="Export filtered records to RFC-4180 CSV"
            className="text-xs font-semibold gap-1 text-foreground"
          >
            <Download className="size-3" aria-hidden="true" /> Export CSV ({filteredData.length})
          </Button>
          {/* No "Reset Sample Data" here. It rewrote the browser's copy of the board,
              which the board no longer shows (the page always passes the server's
              applications), so it changed nothing anyone could see. */}
        </div>
      </AdminToolbar>

      {/* TanStack Table Container */}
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
                  <tr key={row.id} className="hover:bg-muted/30 transition-colors">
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
                    <SlidersHorizontal className="size-6 mx-auto mb-2 text-muted-foreground/60" aria-hidden="true" />
                    <p className="text-sm font-medium">No adoption applications found.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <AdminPaginationBar
          shownCount={table.getRowModel().rows.length}
          totalCount={filteredData.length}
          itemLabel="applications"
          pageIndex={table.state.pagination.pageIndex}
          pageCount={table.getPageCount()}
          canPrevious={table.getCanPreviousPage()}
          canNext={table.getCanNextPage()}
          onPrevious={() => table.previousPage()}
          onNext={() => table.nextPage()}
        />
      </Card>

      {/* Review Dialog */}
      <ApplicationDetailDialog
        application={activeAppForDetail}
        changing={isActiveAppChanging}
        emailOwed={isActiveAppEmailOwed}
        open={isDetailOpen}
        onOpenChange={setIsDetailOpen}
        onUpdateStatus={handleUpdateStatusWithNotes}
        canReview={canReview}
      />

      {/* Delete / Archive Confirmation */}
      <Dialog open={!!deleteCandidate} onOpenChange={(o) => !o && setDeleteCandidate(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-destructive">
              Delete Adoption Application
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Are you sure you want to remove the application for <strong>{deleteCandidate?.petName}</strong> submitted by <strong>{deleteCandidate?.applicantName}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteCandidate(null)} className="text-xs">
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={confirmDelete} className="text-xs font-semibold">
              Yes, Remove Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
