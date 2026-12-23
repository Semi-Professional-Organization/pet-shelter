"use client";

import { buttonVariants } from "@/components/ui/button";
import { useTypedTranslation } from "@/components/providers/LanguageProvider";
import { cn } from "@/lib/utils";

/**
 * The id each shell gives its content area, and the only place the skip link leads.
 *
 * The area takes no `tabIndex`: browsers move the keyboard position without it, and with it a click
 * on any text in the page would send the next Tab back to the top of the content.
 */
export const MAIN_CONTENT_ID = "main-content";

/**
 * The first Tab stop of a shell: jumps past its navigation. Off screen until it has focus.
 *
 * A plain `<a>`, not `next/link`: the browser's own jump moves the keyboard position, and it works
 * before the page's scripts do.
 */
export function SkipLink({ className }: { className?: string }) {
  const { t } = useTypedTranslation();

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className={cn(
        buttonVariants({ variant: "contrast" }),
        "fixed -top-full left-3 z-50 focus:top-3 print:hidden",
        className
      )}
    >
      {t("nav.skipToContent")}
    </a>
  );
}
