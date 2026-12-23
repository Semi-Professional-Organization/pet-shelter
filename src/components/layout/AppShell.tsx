"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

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
      <Navbar />
      <main className="w-full flex-1">{children}</main>
      <Footer />
    </div>
  );
}
