"use client";

import React, { useMemo, useRef } from "react";
import { flexRender, useTable } from "@tanstack/react-table";
import { adminTableFeatures, type AdminColumnDef } from "./adminTableFeatures";
import type { AdoptionApplicationRecord } from "@/types/application";
import { ApplicationDetailDialog } from "@/components/admin/ApplicationDetailDialog";
import {
  AdminPaginationBar,
  AdminToolbar,
  adminSelectClass,
} from "@/components/admin/AdminPrimitives";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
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
  buildApplicationStatusFilterOptions,
  getApplicationStatusPresentation,
} from "@/lib/presentation/applicationStatusPresentation";
import { ApplicationStatusIcon } from "@/components/admin/ApplicationStatusIcon";

/**
 * Where each cell sits once the admin area is too narrow for six columns and a row becomes a card:
 * applicant and status share the first line, the actions take the last. The table's roles are
 * written out below because `display: grid` takes the native ones away.
 */
const CARD_CELL: Record<string, string> = {
  applicantName: "@max-4xl/admin:col-start-1 @max-4xl/admin:row-start-1",
  status: "@max-4xl/admin:col-start-2 @max-4xl/admin:row-start-1 @max-4xl/admin:justify-self-end",
  petName: "@max-4xl/admin:col-span-2",
  housingType: "@max-4xl/admin:col-start-1",
  createdAt: "@max-4xl/admin:justify-self-end",
  actions: "@max-4xl/admin:col-span-2",
};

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
    openApplication,
    setIsDetailOpen,
    setDeleteCandidate,
    setStatusError,
    setEmailWarning,
    dismissClosedNotice,
    handleUpdateStatusWithNotes,
    confirmDelete,
    handleExportCsv,
  } = handlers;

  // The button that opened a dialog takes the focus back. When its row has gone (deleted, filtered
  // out, or on a page the board has left), the list's heading takes it, not another applicant's
  // button. Not the list itself: Base UI would pass the focus on to its first button.
  const openerRef = useRef<HTMLElement | null>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = () => (openerRef.current?.isConnected ? openerRef.current : listHeadingRef.current);

  const columns = useMemo<AdminColumnDef<AdoptionApplicationRecord>[]>(
    () => [
      {
        accessorKey: "applicantName",
        header: "Applicant",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="wrap-anywhere @4xl/admin:min-w-42">
              <p className="font-heading text-base font-bold text-foreground">{app.applicantName}</p>
              <p className="text-xs text-muted-foreground">{app.email}</p>
              <p className="text-xs font-mono text-muted-foreground">{app.phone}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "petName",
        header: "Animal",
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
        header: "Housing",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="text-xs text-foreground capitalize">
              <p className="font-semibold">{app.housingType.replace(/_/g, " ")}</p>
              <p className="text-muted-foreground">Fenced: {app.hasFencedYard.replace(/_/g, " ")}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "createdAt",
        header: "Applied",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium whitespace-nowrap text-muted-foreground">
            <span className="font-sans @4xl/admin:hidden">Applied </span>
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
            <span className={cn(status.chipClass, "whitespace-nowrap")}>
              <ApplicationStatusIcon tone={status.tone} className="size-3" />
              {status.label}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const app = row.original;
          return (
            <div className="flex items-center gap-1.5 justify-end">
              {/* A decision is made in the dialog, which says what approving does before it is saved. */}
              <Button
                variant="outline"
                size="sm"
                onClick={(event) => {
                  openerRef.current = event.currentTarget;
                  openApplication(app);
                }}
                aria-label={`${canReview ? "Review" : "View"} application from ${app.applicantName} for ${app.petName}`}
                className="@max-4xl/admin:min-h-11 @max-lg/admin:flex-1"
              >
                <Eye aria-hidden="true" /> {canReview ? "Review" : "View"}
              </Button>

              {canDelete && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={(event) => {
                    openerRef.current = event.currentTarget;
                    setDeleteCandidate(app);
                  }}
                  className="text-destructive hover:text-destructive @max-4xl/admin:size-11"
                  title="Archive / Delete application"
                  aria-label={`Delete application from ${app.applicantName} for ${app.petName}`}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [canReview, canDelete, openApplication, setDeleteCandidate]
  );

  const table = useTable({
    features: adminTableFeatures,
    data: filteredData,
    columns,
    // By application, not position: a row that moves up must not inherit the last one's buttons.
    getRowId: (app) => app.id,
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

      {/* Always mounted: a screen reader announces text put into a live region it already knows.
          `aria-live` is written out because the text arrives while the review dialog is open, and
          Base UI hides everything outside a dialog but the elements that carry the attribute. */}
      <div role="status" aria-live="polite" className={closedNotices.length > 0 ? "space-y-3" : "sr-only"}>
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
      <Card
        size="none"
        className="has-[h2:focus]:outline-2 has-[h2:focus]:outline-offset-2 has-[h2:focus]:outline-ring"
      >
        <h2 ref={listHeadingRef} tabIndex={-1} className="sr-only">
          Applications list
        </h2>
        <div className="relative overflow-x-auto">
          <table role="table" className="w-full border-collapse text-left text-sm @max-4xl/admin:block">
            <thead
              role="rowgroup"
              className="@max-4xl/admin:sr-only border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              {table.getHeaderGroups().map((headerGroup) => (
                <tr role="row" key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th role="columnheader" scope="col" key={header.id} className="p-3.5 sm:p-4">
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody role="rowgroup" className="divide-y divide-border/60 @max-4xl/admin:block">
              {table.getRowModel().rows.length > 0 ? (
                table.getRowModel().rows.map((row) => (
                  <tr
                    role="row"
                    key={row.id}
                    className="transition-colors hover:bg-muted/30 @max-4xl/admin:grid @max-4xl/admin:grid-cols-[minmax(0,1fr)_auto] @max-4xl/admin:gap-3 @max-4xl/admin:p-4"
                  >
                    {row.getAllCells().map((cell) => (
                      <td
                        role="cell"
                        key={cell.id}
                        className={cn("p-3.5 align-middle sm:p-4 @max-4xl/admin:p-0", CARD_CELL[cell.column.id])}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr role="row" className="@max-4xl/admin:block">
                  <td
                    role="cell"
                    colSpan={columns.length}
                    className="p-8 text-center text-muted-foreground @max-4xl/admin:block"
                  >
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
        finalFocus={returnFocus}
      />

      {/* Delete / Archive Confirmation */}
      <Dialog open={!!deleteCandidate} onOpenChange={(o) => !o && setDeleteCandidate(null)}>
        <DialogContent className="sm:max-w-md" finalFocus={returnFocus}>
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
            <Button variant="destructive" size="sm" onClick={() => {
                // The row goes with this click, and its button with it.
                openerRef.current = null;
                confirmDelete();
              }} className="text-xs font-semibold">
              Yes, Remove Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
