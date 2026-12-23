"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PawPrint } from "lucide-react";
import { useAdminAuth } from "@/lib/client/adminAuth";
import { PERMISSIONS, roleHasPermission } from "@/lib/security/permissions";
import { adminSectionsFor } from "@/lib/security/adminSections";
import { getVolunteerFormLinks } from "@/actions/settings";
import { AdminShell } from "@/components/layout/AdminShell";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // /admin/invite is reached from an emailed link by someone with no session yet.
  const isPublicAdminRoute = pathname === "/admin/login" || pathname === "/admin/invite";

  const { user, isAuthenticated, isLoading, logout } = useAdminAuth({
    syncWithServer: !isPublicAdminRoute,
  });
  const [volunteerResponsesUrl, setVolunteerResponsesUrl] = useState("");

  const canOpenVolunteerResponses = roleHasPermission(
    user?.role,
    PERMISSIONS.REVIEW_APPLICATIONS
  );

  useEffect(() => {
    // Wait until the server confirms the role so stale cached roles do not trigger refused reads.
    if (isLoading || !isAuthenticated || !canOpenVolunteerResponses) return;
    let active = true;
    getVolunteerFormLinks()
      .then((links) => {
        if (active) setVolunteerResponsesUrl(links.volunteerFormResponsesUrl);
      })
      .catch(() => {
        // Non-fatal: the shortcut stays hidden.
      });
    return () => {
      active = false;
    };
  }, [isLoading, isAuthenticated, canOpenVolunteerResponses]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicAdminRoute) {
      router.push("/admin/login");
    }
  }, [isLoading, isAuthenticated, isPublicAdminRoute, router]);

  if (isPublicAdminRoute) {
    return <main className="w-full flex-1">{children}</main>;
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center space-y-3 bg-work-ground p-8">
        <div className="flex size-10 animate-pulse items-center justify-center rounded-mark bg-primary text-primary-foreground">
          <PawPrint className="size-5" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Verifying Staff Session...
        </p>
      </main>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  // Gate on the server-reported role so VOLUNTEER never inherits STAFF sections via normalizeRole.
  const navLinks = adminSectionsFor(user?.role);

  return (
    <AdminShell
      userName={user?.name}
      userRole={user?.role}
      navLinks={navLinks}
      activeHref={pathname}
      volunteerResponsesUrl={volunteerResponsesUrl}
      canOpenVolunteerResponses={canOpenVolunteerResponses}
      onSignOut={() => {
        logout();
        router.push("/admin/login");
      }}
    >
      {children}
    </AdminShell>
  );
}
