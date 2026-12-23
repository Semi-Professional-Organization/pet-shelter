"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAdminAuth } from "@/lib/client/adminAuth";
import { PERMISSIONS, roleHasPermission } from "@/lib/security/permissions";
import { adminSectionsFor, type AdminSectionHref } from "@/lib/security/adminSections";
import { getVolunteerFormLinks } from "@/actions/settings";
import { isUsableFormUrl } from "@/lib/volunteerFormUrl";
import {
  PawPrint,
  Dog,
  FileText,
  Settings,
  LogOut,
  ExternalLink,
  Bell,
  ShieldCheck,
  Wallet,
  HandCoins,
  ClipboardList,
  HelpCircle,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";

// Keyed by the section table's own hrefs, so a section added there without an icon
// here fails to compile rather than rendering a tab with nothing in it.
const SECTION_ICONS: Record<AdminSectionHref, LucideIcon> = {
  "/admin/pets": Dog,
  "/admin/applications": FileText,
  "/admin/faqs": HelpCircle,
  "/admin/transparency": Wallet,
  "/admin/donations": HandCoins,
  "/admin/members": Users,
  "/admin/audit": ShieldCheck,
  "/admin/settings": Settings,
  "/admin/bulletins": Bell,
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // /admin/invite is reached from an emailed link by someone who has no
  // session yet, so it must not be forced through the sign-in redirect.
  const isPublicAdminRoute = pathname === "/admin/login" || pathname === "/admin/invite";

  // No session check on those two pages: they render as they are, so the answer
  // would be a member-row read nobody uses.
  const { user, isAuthenticated, isLoading, checkFailed, logout } = useAdminAuth({
    syncWithServer: !isPublicAdminRoute,
  });
  const [volunteerResponsesUrl, setVolunteerResponsesUrl] = useState("");
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "failed">("idle");

  // Volunteer intake lives in an external Google Form; whoever reviews
  // applications gets a direct shortcut to its responses sheet. Expressed as the
  // capability rather than as `ADMIN || COORDINATOR`: the literal pair predates
  // the permission matrix and silently excluded every role added since.
  // REVIEW_APPLICATIONS resolves to exactly the same people it used to.
  const canOpenVolunteerResponses = roleHasPermission(user?.role, PERMISSIONS.REVIEW_APPLICATIONS);

  useEffect(() => {
    // Not before the server has answered: until then the role is the browser's cached
    // copy, which may still hold one the member has since lost.
    if (isLoading || !isAuthenticated || !canOpenVolunteerResponses) return;
    let active = true;
    getVolunteerFormLinks()
      .then((links) => {
        if (active) setVolunteerResponsesUrl(links.volunteerFormResponsesUrl);
      })
      .catch(() => {
        // Non-fatal: the shortcut simply stays hidden.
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
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-card flex flex-col items-center justify-center p-8 space-y-3">
        <div className="flex size-10 items-center justify-center bg-primary text-primary-foreground animate-pulse">
          <PawPrint className="size-5" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Verifying Staff Session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (!checkFailed) return null;
    // Nobody can say who this is, so there is no console to draw. Not the sign-in form: the member may
    // still be signed in, and in an outage that form cannot work either.
    return (
      <div
        role="alert"
        className="min-h-screen bg-card flex flex-col items-center justify-center gap-4 p-8 text-center"
      >
        <div className="space-y-1.5 max-w-md">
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
      </div>
    );
  }

  // Presentation, not enforcement: every page and action guards itself
  // server-side. Drawn from the table each page's gate also reads, so a tab is
  // shown exactly when its page will open for this role.
  //
  // Gated on the role as the server reported it, not a normalised copy:
  // `normalizeRole` folds VOLUNTEER onto STAFF, which would show a volunteer the
  // applications tab that every guard behind it refuses.
  const navLinks = adminSectionsFor(user?.role);

  return (
    <div className="min-h-screen bg-card flex flex-col">
      {/* Top Admin Header */}
      <header className="border-b border-border bg-background px-6 sm:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center bg-primary text-primary-foreground">
            <PawPrint className="size-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-heading text-lg font-bold tracking-tight text-foreground">
                Hope for Strays
              </span>
              <span className="bg-muted px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-foreground/80 border border-border">
                Staff Admin
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Petaling Jaya Sanctuary • Logged in as <strong className="text-foreground">{user?.name}</strong>
            </p>
          </div>
        </div>

        {/* Top Right Controls */}
        <div className="flex items-center gap-2.5">
          {canOpenVolunteerResponses && isUsableFormUrl(volunteerResponsesUrl) && (
            <a
              href={volunteerResponsesUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="volunteer-responses-shortcut"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground border border-border px-3 py-1.5 bg-background"
            >
              <ClipboardList className="size-3.5" />
              Open Volunteer Form Responses
            </a>
          )}

          <Link
            href="/"
            target="_blank"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground border border-border px-3 py-1.5 bg-background"
          >
            <ExternalLink className="size-3.5" />
            Live Public Site
          </Link>

          <Button
            variant="outline"
            size="xs"
            disabled={signOutState === "pending"}
            // The browser holds its cookie until the server answers, so the sign-in form waits for that:
            // the redirect above follows from nobody being signed in.
            onClick={async () => {
              setSignOutState("pending");
              setSignOutState((await logout()) ? "idle" : "failed");
            }}
            className="text-xs gap-1 font-semibold text-destructive hover:text-destructive"
          >
            <LogOut className="size-3" />
            {signOutState === "pending" ? "Signing Out..." : "Sign Out"}
          </Button>
        </div>
      </header>

      {signOutState === "failed" && (
        <p role="alert" className="border-b border-destructive/30 bg-destructive/10 px-6 sm:px-8 py-3 text-xs text-destructive">
          We could not confirm the sign-out, so you may still be signed in. Reload this page, then sign out
          again.
        </p>
      )}

      {/* Navigation Tabs Bar */}
      <div className="border-b border-border bg-muted/30 px-6 sm:px-8">
        <nav className="flex space-x-6 overflow-x-auto" aria-label="Admin Tabs">
          {navLinks.map((tab) => {
            const Icon = SECTION_ICONS[tab.href];
            const isActive = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex items-center gap-2 py-3 text-xs sm:text-sm font-semibold uppercase tracking-wider border-b-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Admin Content Container */}
      <main className="flex-1 w-full p-6 sm:p-8 lg:p-10">
        {children}
      </main>
    </div>
  );
}
