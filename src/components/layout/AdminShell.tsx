"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import {
  Bell,
  ClipboardList,
  Dog,
  ExternalLink,
  FileText,
  HandCoins,
  HelpCircle,
  LogOut,
  PawPrint,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { groupAdminSections, type AdminSection, type AdminSectionHref } from "@/lib/security/adminSections";
import { ROLE_LABELS, type CanonicalRole } from "@/lib/security/permissions";
import { isUsableFormUrl } from "@/lib/volunteerFormUrl";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";

// Keyed by section href so adding a section without an icon fails to compile.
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

export interface AdminShellProps {
  userName?: string;
  userRole?: string;
  navLinks: readonly AdminSection[];
  activeHref: string;
  volunteerResponsesUrl?: string;
  canOpenVolunteerResponses?: boolean;
  headerActions?: ReactNode;
  signOutState?: "idle" | "pending" | "failed";
  onSignOut: () => void | Promise<void>;
  children: ReactNode;
}

export function AdminShell(props: AdminShellProps) {
  return (
    <SidebarProvider>
      <AdminShellFrame {...props} />
    </SidebarProvider>
  );
}

function AdminShellFrame({
  userName,
  userRole,
  navLinks,
  activeHref,
  volunteerResponsesUrl = "",
  canOpenVolunteerResponses = false,
  headerActions,
  signOutState = "idle",
  onSignOut,
  children,
}: AdminShellProps) {
  const { setOpenMobile } = useSidebar();
  const navId = useId();
  const activeLabel =
    navLinks.find((tab) => tab.href === activeHref)?.label ?? "Staff Portal";

  const closeMobile = () => setOpenMobile(false);

  return (
    <>
      <Sidebar collapsible="icon" className="border-sidebar-border">
        <SidebarHeader className="min-h-16 justify-center border-b border-sidebar-border p-3 pr-14 md:min-h-0 md:pr-3 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-mark bg-primary text-primary-foreground">
              <PawPrint className="size-4" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate font-heading text-base font-bold leading-tight tracking-tight text-sidebar-foreground">
                Hope for Strays
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                Staff Portal
              </span>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <nav aria-label="Admin Tabs">
            {groupAdminSections(navLinks).map((group) => {
              const headingId = `${navId}-${group.label}`;
              return (
                <SidebarGroup key={group.label} className="py-0.5">
                  <SidebarGroupLabel id={headingId} className="h-6 group-data-[collapsible=icon]:-mt-6">{group.label}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu aria-labelledby={headingId}>
                      {group.sections.map((tab) => {
                        const Icon = SECTION_ICONS[tab.href];
                        const isActive = activeHref === tab.href;
                        return (
                          <SidebarMenuItem key={tab.href}>
                            <SidebarMenuButton
                              isActive={isActive}
                              tooltip={tab.label}
                              render={
                                <Link
                                  href={tab.href}
                                  aria-current={isActive ? "page" : undefined}
                                  onClick={closeMobile}
                                />
                              }
                            >
                              <Icon aria-hidden="true" />
                              <span>{tab.label}</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              );
            })}
          </nav>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:px-0">
          {userName ? (
            <div className="px-1 pb-1 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-semibold text-sidebar-foreground">
                {userName}
              </p>
              {userRole ? (
                <p className="truncate text-xs text-muted-foreground">
                  {ROLE_LABELS[userRole as CanonicalRole] ?? userRole}
                </p>
              ) : null}
            </div>
          ) : null}

          <SidebarMenu>
            {canOpenVolunteerResponses && isUsableFormUrl(volunteerResponsesUrl) && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Open Volunteer Form Responses"
                  render={
                    <a
                      href={volunteerResponsesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="volunteer-responses-shortcut"
                      onClick={closeMobile}
                    />
                  }
                >
                  <ClipboardList aria-hidden="true" />
                  <span>Open Volunteer Form Responses</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Live Public Site"
                render={
                  <Link
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={closeMobile}
                  />
                }
              >
                <ExternalLink aria-hidden="true" />
                <span>Live Public Site</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                disabled={signOutState === "pending"}
                tooltip={signOutState === "pending" ? "Signing Out..." : "Sign Out"}
                onClick={async () => {
                  await onSignOut();
                  closeMobile();
                }}
                className="text-destructive hover:text-destructive"
              >
                <LogOut aria-hidden="true" />
                <span>{signOutState === "pending" ? "Signing Out..." : "Sign Out"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>

        {/* Kept outside the sidebar's edge: by default half of it covers the list's scrollbar. */}
        <SidebarRail className="after:start-0 ltr:translate-x-0" />
      </Sidebar>

      <SidebarInset className="flex min-h-svh flex-col bg-work-ground">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-work-panel/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SidebarTrigger />
            {/* Phones only: from md up it would repeat the page's own heading. */}
            <Separator orientation="vertical" className="h-5 md:hidden" />
            <span className="truncate md:hidden font-heading text-base font-bold tracking-tight text-foreground">
              {activeLabel}
            </span>
          </div>

          {headerActions ? (
            <div className="flex shrink-0 items-center gap-2">{headerActions}</div>
          ) : null}
        </header>

        {signOutState === "failed" && (
          <p
            role="alert"
            className="border-b border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive sm:px-6"
          >
            We could not confirm the sign-out, so you may still be signed in. Reload this page, then sign out
            again.
          </p>
        )}

        <div className="@container/admin w-full flex-1 p-6 sm:p-8 lg:p-10">{children}</div>
      </SidebarInset>
    </>
  );
}
