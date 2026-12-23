"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Loader2,
  AlertCircle,
} from "lucide-react";

import { FaqFormDialog } from "@/components/admin/FaqFormDialog";
import { AdminToolbar, adminSelectClass } from "@/components/admin/AdminPrimitives";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  createFaqAction,
  deleteFaqAction,
  reorderFaqAction,
  toggleFaqPublishedAction,
  updateFaqAction,
} from "@/actions/faqs";
import { FAQ_CATEGORY_LABELS } from "@/lib/presentation/categoryTabs";
import { sortFaqRecords } from "@/lib/domain/faq";
import { FAQ_CATEGORIES, FaqFormInput } from "@/lib/validations/faq";
import { FaqRecord } from "@/types/faq";
import { cn } from "@/lib/utils";

const UNREACHABLE_MESSAGE = "Could not reach the server. Refresh the page to see whether the change was made.";

type CategoryFilter = (typeof FAQ_CATEGORIES)[number] | "all";
type PublishedFilter = "all" | "published" | "draft";

/** Matches a record against the toolbar query, across both languages. */
function matches(faq: FaqRecord, query: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  const haystack = [faq.question, faq.answer, faq.questionMs, faq.answerMs]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());
  return q
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.some((text) => text.includes(term)));
}

export function FaqDataTable({ initialFaqs }: { initialFaqs: FaqRecord[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [published, setPublished] = useState<PublishedFilter>("all");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FaqRecord | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<FaqRecord | null>(null);
  /** Row-action failures, shown in the page banner. */
  const [error, setError] = useState<string | null>(null);
  /** Create/edit failures, shown inside the dialog that covers the banner. */
  const [saveError, setSaveError] = useState<string | null>(null);

  const faqs = initialFaqs;

  const filtered = useMemo(
    () =>
      faqs.filter((f) => {
        if (category !== "all" && f.category !== category) return false;
        if (published === "published" && !f.isPublished) return false;
        if (published === "draft" && f.isPublished) return false;
        return matches(f, search);
      }),
    [faqs, category, published, search]
  );

  /**
   * Rows are grouped by category because `displayOrder` — and therefore the
   * move up/down buttons — is scoped to a category, not the whole table.
   */
  const groups = useMemo(
    () =>
      FAQ_CATEGORIES.map((value) => ({
        value,
        label: FAQ_CATEGORY_LABELS[value].labelEn,
        rows: sortFaqRecords(filtered.filter((f) => f.category === value)),
        // Boundary checks use the unfiltered set so a hidden neighbour is still
        // recognised as a valid swap target.
        fullOrder: sortFaqRecords(faqs.filter((f) => f.category === value)),
      })).filter((g) => g.rows.length > 0),
    [filtered, faqs]
  );

  /** Runs a server action, surfaces its error, and refreshes the table data. */
  function run(action: () => Promise<{ success: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.success) {
          setError(result.error ?? "The operation failed.");
          return;
        }
        router.refresh();
      } catch (err) {
        // Uncaught in a transition, it would replace the whole section with the error page.
        console.error("[faqs] row action failed before returning a result", err);
        setError(UNREACHABLE_MESSAGE);
      }
    });
  }

  function handleOpenCreate() {
    setEditingFaq(null);
    setSaveError(null);
    setIsFormOpen(true);
  }

  function handleOpenEdit(faq: FaqRecord) {
    setEditingFaq(faq);
    setSaveError(null);
    setIsFormOpen(true);
  }

  async function handleSave(data: FaqFormInput): Promise<boolean> {
    // A failed save reports into the dialog, not the page banner: the banner
    // sits behind the still-open modal, so routing errors there showed the
    // admin nothing while the Save button silently re-enabled.
    setSaveError(null);
    let result: { success: boolean; error?: string };
    try {
      result = editingFaq
        ? await updateFaqAction(editingFaq.id, data)
        : await createFaqAction(data);
    } catch (err) {
      console.error("[faqs] save failed before returning a result", err);
      setSaveError(UNREACHABLE_MESSAGE);
      return false;
    }

    if (!result.success) {
      setSaveError(result.error ?? "Could not save the FAQ entry.");
      return false;
    }

    setIsFormOpen(false);
    setEditingFaq(null);
    router.refresh();
    return true;
  }

  /** Next free slot at the end of the currently selected category. */
  const nextDisplayOrder = useMemo(() => {
    const scope = category === "all" ? faqs : faqs.filter((f) => f.category === category);
    return scope.length === 0 ? 0 : Math.max(...scope.map((f) => f.displayOrder)) + 1;
  }, [faqs, category]);

  const publishedCount = faqs.filter((f) => f.isPublished).length;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <AdminToolbar>
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions and answers…"
              className="pl-9"
              aria-label="Search FAQ entries"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CategoryFilter)}
            className={adminSelectClass}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {FAQ_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {FAQ_CATEGORY_LABELS[value].labelEn}
              </option>
            ))}
          </select>

          <select
            value={published}
            onChange={(e) => setPublished(e.target.value as PublishedFilter)}
            className={adminSelectClass}
            aria-label="Filter by publication status"
          >
            <option value="all">Published &amp; drafts</option>
            <option value="published">Published only</option>
            <option value="draft">Drafts only</option>
          </select>
        </div>

        <Button onClick={handleOpenCreate} className="shrink-0">
          <Plus className="size-4" aria-hidden="true" />
          Add FAQ
        </Button>
      </AdminToolbar>

      <p className="text-xs text-muted-foreground">
        {faqs.length} total · {publishedCount} published · {faqs.length - publishedCount} draft
        {filtered.length !== faqs.length && ` · ${filtered.length} matching filters`}
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Grouped table */}
      {groups.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="text-sm text-muted-foreground">
            No FAQ entries match the current filters.
          </p>
        </Card>
      ) : (
        <div className={cn("space-y-8", isPending && "opacity-60 pointer-events-none")}>
          {groups.map((group) => (
            <section key={group.value}>
              <h2 className="font-heading text-base font-bold text-foreground mb-2">
                {group.label}
                <span className="ml-2 font-normal normal-case tracking-normal">
                  ({group.rows.length})
                </span>
              </h2>

              <Card size="none" className="divide-y divide-border/60">
                {group.rows.map((faq) => {
                  const position = group.fullOrder.findIndex((f) => f.id === faq.id);
                  const isFirst = position === 0;
                  const isLast = position === group.fullOrder.length - 1;

                  return (
                    <div
                      key={faq.id}
                      className="flex flex-col sm:flex-row sm:items-start gap-3 p-4"
                    >
                      {/* Reorder controls */}
                      <div className="flex sm:flex-col gap-1 shrink-0">
                        <Button
                          variant="outline"
                          size="icon-xs"
                          disabled={isFirst || isPending}
                          onClick={() => run(() => reorderFaqAction(faq.id, "up"))}
                          aria-label={`Move "${faq.question}" up`}
                          title="Move up"
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon-xs"
                          disabled={isLast || isPending}
                          onClick={() => run(() => reorderFaqAction(faq.id, "down"))}
                          aria-label={`Move "${faq.question}" down`}
                          title="Move down"
                        >
                          <ArrowDown />
                        </Button>
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-sm border border-border px-1.5 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
                            #{faq.displayOrder}
                          </span>
                          {!faq.isPublished && (
                            <span className="rounded-sm bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                              Draft
                            </span>
                          )}
                          {!faq.questionMs && (
                            <span
                              className="rounded-sm bg-muted/60 px-2 py-0.5 text-xs font-semibold text-muted-foreground"
                              title="No Bahasa Malaysia translation; Malay visitors see the English copy"
                            >
                              EN only
                            </span>
                          )}
                        </div>

                        <p className="font-semibold text-sm text-foreground break-words">
                          {faq.question}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                          {faq.answer}
                        </p>
                      </div>

                      {/* Row actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            run(() => toggleFaqPublishedAction(faq.id, !faq.isPublished))
                          }
                          disabled={isPending}
                          title={faq.isPublished ? "Unpublish" : "Publish"}
                        >
                          {faq.isPublished ? <Eye /> : <EyeOff />}
                          {faq.isPublished ? "Live" : "Draft"}
                        </Button>
                        <Button
                          variant="outline"
                          size="icon-xs"
                          onClick={() => handleOpenEdit(faq)}
                          disabled={isPending}
                          aria-label={`Edit "${faq.question}"`}
                          title="Edit"
                        >
                          <Edit2 />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon-xs"
                          onClick={() => setDeleteCandidate(faq)}
                          disabled={isPending}
                          aria-label={`Delete "${faq.question}"`}
                          title="Delete"
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      )}

      {isPending && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Saving…
        </p>
      )}

      <FaqFormDialog
        open={isFormOpen}
        onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) setSaveError(null);
        }}
        editingFaq={editingFaq}
        nextDisplayOrder={nextDisplayOrder}
        error={saveError}
        onSave={handleSave}
      />

      {/* Delete confirmation */}
      <Dialog
        open={!!deleteCandidate}
        onOpenChange={(open) => !open && setDeleteCandidate(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this FAQ entry?</DialogTitle>
            <DialogDescription>
              &ldquo;{deleteCandidate?.question}&rdquo; will be removed from the public
              FAQ page permanently. This cannot be undone — unpublish it instead if you
              only want to hide it for now.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteCandidate(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const target = deleteCandidate;
                setDeleteCandidate(null);
                if (target) run(() => deleteFaqAction(target.id));
              }}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
