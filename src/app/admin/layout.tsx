"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { PawPrint } from "lucide-react";
import { useAdminAuth } from "@/lib/client/adminAuth";
import { PERMISSIONS, roleHasPermission } from "@/lib/security/permissions";
import { adminSectionsFor } from "@/lib/security/adminSections";
import { getVolunteerFormLinks } from "@/actions/settings";
import { AdminShell } from "@/components/layout/AdminShell";
import { Button } from "@/components/ui/button";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // /admin/invite is reached from an emailed link by someone with no session yet.
  const isPublicAdminRoute = pathname === "/admin/login" || pathname === "/admin/invite";

  // No session check on those two pages: they render as they are, so the answer
  // would be a member-row read nobody uses.
  const { user, isAuthenticated, isLoading, checkFailed, logout } = useAdminAuth({
    syncWithServer: !isPublicAdminRoute,
  });
  const [volunteerResponsesUrl, setVolunteerResponsesUrl] = useState("");
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "failed">("idle");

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
    if (!isLoading && !isAuthenticated && !checkFailed && !isPublicAdminRoute) {
      router.push("/admin/login");
    }
  }, [isLoading, isAuthenticated, checkFailed, isPublicAdminRoute, router]);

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
    if (!checkFailed) return null;
    // Nobody can say who this is, so there is no console to draw. Not the sign-in form: the member may
    // still be signed in, and in an outage that form cannot work either.
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-work-ground p-8 text-center">
        <div role="alert" className="max-w-md space-y-1.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Your sign-in could not be checked
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            You have not been signed out. Wait a few minutes, then try again.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          Try Again
        </Button>
        <Link href="/admin/login" className="text-xs text-muted-foreground underline hover:text-foreground">
          Go to the sign-in page
        </Link>
      </main>
    );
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
      signOutState={signOutState}
      onSignOut={async () => {
        setSignOutState("pending");
        setSignOutState((await logout()) ? "idle" : "failed");
      }}
    >
      {children}
    </AdminShell>
  );
}
