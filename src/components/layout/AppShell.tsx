"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { MAIN_CONTENT_ID, SkipLink } from "@/components/layout/SkipLink";

export function isAdminPathname(pathname: string | null): boolean {
  return pathname === "/admin" || Boolean(pathname?.startsWith("/admin/"));
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (isAdminPathname(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen w-full flex-col border border-frame-border bg-work-ground shadow-xs">
      <SkipLink className="focus-visible:outline-primary-foreground" />
      <Navbar />
      <main id={MAIN_CONTENT_ID} className="w-full flex-1 scroll-mt-16 outline-none">
        {children}
      </main>
      <Footer />
    </div>
  );
}
