import type { ComponentProps, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const adminSelectClass =
  "rounded-md border border-input bg-work-ground px-3 py-2 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50";

export const adminFieldSelectClass =
  "w-full rounded-md border border-input bg-work-ground px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50";

export interface AdminPageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function AdminPageHeader({
  title,
  description,
  action,
  className,
}: AdminPageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function AdminToolbar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col items-stretch justify-between gap-4 rounded-card bg-work-panel p-4 sm:p-5 lg:flex-row lg:items-center",
        className
      )}
      {...props}
    />
  );
}

export interface AdminPaginationBarProps {
  shownCount: number;
  totalCount: number;
  itemLabel: string;
  pageIndex: number;
  pageCount: number;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  className?: string;
}

export function AdminPaginationBar({
  shownCount,
  totalCount,
  itemLabel,
  pageIndex,
  pageCount,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
  className,
}: AdminPaginationBarProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-between gap-3 border-t border-border bg-work-panel px-4 py-3 text-xs text-muted-foreground sm:flex-row",
        className
      )}
    >
      <div>
        Showing <strong className="text-foreground">{shownCount}</strong> of{" "}
        <strong className="text-foreground">{totalCount}</strong> {itemLabel}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="xs"
          onClick={onPrevious}
          disabled={!canPrevious}
          className="text-xs"
        >
          <ChevronLeft className="mr-0.5 size-3.5" aria-hidden="true" /> Previous
        </Button>
        <span className="px-2 font-mono">
          Page {pageIndex + 1} of {pageCount || 1}
        </span>
        <Button
          variant="outline"
          size="xs"
          onClick={onNext}
          disabled={!canNext}
          className="text-xs"
        >
          Next <ChevronRight className="ml-0.5 size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
