"use client";

import type { MouseEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { useTypedTranslation } from "@/components/providers/LanguageProvider";
import { cn } from "@/lib/utils";

/** The id each shell gives its content area, and the only place the skip link leads. */
export const MAIN_CONTENT_ID = "main-content";

/**
 * Moves the page and the keyboard position to the content.
 *
 * Not left to the browser: its jump adds a history entry that Next's router ignores, so a later Back
 * to it changed the address and left the wrong page on screen. `next/link` adds a good entry but
 * leaves focus on the link.
 *
 * The content can take focus only until focus leaves it or the reader presses the pointer in it. With
 * a lasting `tabindex`, a click on any text would send the next Tab back to the top of the content.
 */
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  const content = document.getElementById(MAIN_CONTENT_ID);
  if (!content) return;
  event.preventDefault();
  const release = () => content.removeAttribute("tabindex");
  content.tabIndex = -1;
  content.addEventListener("blur", release, { once: true });
  content.addEventListener("pointerdown", release, { once: true });
  content.scrollIntoView({ behavior: "instant" });
  content.focus({ preventScroll: true });
}

/** The first Tab stop of a shell: jumps past its navigation. Off screen until it has focus. */
export function SkipLink({ className }: { className?: string }) {
  const { t } = useTypedTranslation();

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={skipToContent}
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
