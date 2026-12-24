"use client";

import { SHELTER_PHONE_DISPLAY } from "@/lib/domain/shelterIdentity";
import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Menu,
  Heart,
  HeartHandshake,
  Compass,
  ChevronDown,
  PawPrint,
  Home,
  Package,
  Newspaper,
  PieChart,
  Users,
  HelpCircle,
  Search,
  Award,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { LanguageToggle } from "@/components/providers/LanguageToggle";
import { PetMatchQuiz } from "@/components/features/pets/PetMatchQuiz";
import { SponsorshipModal } from "@/components/features/pets/SponsorshipModal";
import { useTypedTranslation } from "@/components/providers/LanguageProvider";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface NavLinkItem {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive?: (pathname: string) => boolean;
}

interface NavbarProps {
  /**
   * `isSponsorshipEnabled()`, read by the root layout. Defaults to off, so a caller that
   * forgets it hides sponsorship rather than showing it.
   */
  sponsorshipEnabled?: boolean;
}

export function Navbar({ sponsorshipEnabled = false }: NavbarProps = {}) {
  const pathname = usePathname();
  const { isMs, t } = useTypedTranslation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [isSponsorshipOpen, setIsSponsorshipOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const adoptionLinks = [
    {
      href: "/pets",
      label: isMs ? "Lihat Haiwan Reskue" : "Meet Our Animals",
    },
    {
      href: "/adoption",
      label: t("nav.adoptOrFoster"),
    },
    {
      href: "/applications/track",
      label: t("nav.trackApplication"),
    },
  ];

  const getInvolvedLinks = [
    ...(sponsorshipEnabled ? [{ href: "/sponsors", label: t("nav.sponsorWall") }] : []),
    {
      href: "/get-involved#volunteer",
      label: t("nav.volunteer"),
    },
    {
      href: "/get-involved#corporate",
      label: t("nav.corporateCsr"),
    },
    {
      href: "/needs",
      label: t("nav.needs"),
    },
  ];

  const directLinks: NavLinkItem[] = [
    {
      href: "/bulletins",
      label: t("nav.bulletinsShort"),
      icon: Newspaper,
      isActive: (path) => path === "/bulletins",
    },
    {
      href: "/transparency",
      label: t("nav.transparencyShort"),
      icon: PieChart,
      isActive: (path) => path === "/transparency",
    },
    {
      href: "/faq",
      label: t("nav.faq"),
      icon: HelpCircle,
      isActive: (path) => path === "/faq",
    },
  ];

  const mobileLinks: NavLinkItem[] = [
    { href: "/pets", label: t("nav.animals"), icon: PawPrint },
    { href: "/adoption", label: t("nav.adoptOrFoster"), icon: Home },
    // "Donate & Sponsor" while sponsorship is on; plain "Donate" while it is off.
    { href: "/donate", label: t(sponsorshipEnabled ? "nav.donate" : "nav.donateOnly"), icon: Heart },
    { href: "/needs", label: t("nav.needs"), icon: Package },
    ...directLinks,
    { href: "/get-involved", label: t("nav.getInvolved"), icon: Users },
    ...(sponsorshipEnabled
      ? [
          { href: "/sponsors", label: t("nav.sponsorWall"), icon: Award },
          { href: "/sponsor/dashboard", label: t("nav.sponsorPortal"), icon: Sparkles },
        ]
      : []),
    { href: "/applications/track", label: t("nav.trackApplication"), icon: Search },
  ];

  const linkClass = (active: boolean) =>
    cn(
      "leading-tight text-sm font-semibold text-primary-foreground focus-visible:outline-primary-foreground xl:whitespace-nowrap",
      active && "border-b-2 border-primary-foreground pb-0.5"
    );

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-primary/95 backdrop-blur-md">
        <div className="flex h-16 w-full items-center justify-between gap-3 px-6 sm:px-8 lg:px-6 xl:px-10">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 focus-visible:outline-primary-foreground lg:shrink-0"
          >
            <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-mark bg-brand-mark text-primary-foreground shadow-brand-sm ring-1 ring-brand-mark-ring">
              <Image
                src="/android-icon-192x192.png"
                alt=""
                width={36}
                height={36}
                className="h-full w-full object-cover"
                style={{ width: "auto", height: "auto" }}
                priority
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="font-heading text-base font-bold leading-tight tracking-tight text-primary-foreground sm:text-lg lg:whitespace-nowrap">
                Hope for Strays
              </span>
              <span className="hidden text-3xs font-medium uppercase tracking-wider text-primary-foreground 2xl:block">
                {isMs ? "Kewujudan Bersama melalui TNRM" : "Coexistence through TNRM & Education"}
              </span>
            </div>
          </Link>

          <nav
            className="hidden items-center gap-3.5 lg:flex xl:gap-6"
            aria-label={t("nav.mainNavigation")}
          >
            <NavDropdown
              label={isMs ? "Adopsi & Asuh" : "Adopt & Foster"}
              links={adoptionLinks}
              active={
                pathname === "/pets" ||
                pathname.startsWith("/pets/") ||
                pathname === "/adoption" ||
                pathname === "/adopt" ||
                pathname.startsWith("/applications")
              }
              open={openDropdown === "adoption"}
              onOpenChange={(next) => setOpenDropdown(next ? "adoption" : null)}
            />

            <NavDropdown
              label={t("nav.getInvolved")}
              links={getInvolvedLinks}
              active={
                pathname === "/get-involved" ||
                pathname === "/sponsors" ||
                pathname === "/needs" ||
                pathname.startsWith("/sponsor/")
              }
              open={openDropdown === "get-involved"}
              onOpenChange={(next) => setOpenDropdown(next ? "get-involved" : null)}
            />

            {directLinks.map((item) => {
              const active = Boolean(item.isActive?.(pathname));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={linkClass(active)}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <Button
              variant="surface"
              size="xs"
              onClick={() => setIsQuizOpen(true)}
              className="cursor-pointer gap-1.5 px-3 focus-visible:outline-primary-foreground"
            >
              <Compass className="size-3.5" aria-hidden="true" />
              {t("nav.matchQuiz")}
            </Button>

            <Link
              href="/donate"
              className={cn(
                buttonVariants({ variant: "contrast", size: "xs" }),
                "gap-1.5 px-3 focus-visible:outline-primary-foreground"
              )}
            >
              <Heart className="size-3.5" aria-hidden="true" />
              {t("nav.donateShort")}
            </Link>

            <LanguageToggle />
          </div>

          <div className="flex items-center gap-1.5 lg:hidden">
            <LanguageToggle showIcon={false} />
            <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
              <SheetTrigger
                className="inline-flex size-9 items-center justify-center rounded-md text-primary-foreground hover:bg-primary-hover focus-visible:outline-primary-foreground"
                aria-label={t("nav.openMenu")}
              >
                <Menu className="size-5" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] overflow-y-auto bg-work-panel">
                <SheetHeader>
                  <div className="mb-2 flex items-center gap-2">
                    <div className="flex size-7 items-center justify-center overflow-hidden rounded-md bg-brand-mark ring-1 ring-brand-mark-ring">
                      <Image
                        src="/android-icon-192x192.png"
                        alt=""
                        width={28}
                        height={28}
                        className="h-full w-full object-cover"
                        style={{ width: "auto", height: "auto" }}
                      />
                    </div>
                    <SheetTitle className="font-heading text-base font-bold">
                      Hope for Strays
                    </SheetTitle>
                  </div>
                </SheetHeader>
                <div className="flex flex-col gap-3 px-6 py-4">
                  <div className={cn("grid gap-2 pb-2", sponsorshipEnabled ? "grid-cols-2" : "grid-cols-1")}>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setIsMobileOpen(false);
                        setIsQuizOpen(true);
                      }}
                      className="w-full cursor-pointer gap-1"
                    >
                      <Compass className="size-3" aria-hidden="true" />
                      {isMs ? "Kuiz" : "Quiz"}
                    </Button>
                    {sponsorshipEnabled && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setIsMobileOpen(false);
                          setIsSponsorshipOpen(true);
                        }}
                        className="w-full cursor-pointer gap-1"
                      >
                        <HeartHandshake className="size-3" aria-hidden="true" />
                        {isMs ? "Taja" : "Sponsor"}
                      </Button>
                    )}
                  </div>

                  {/* The desktop nav is hidden below lg, so this landmark is the only one there. */}
                  <nav
                    className="space-y-1 border-t border-border pt-3"
                    aria-label={t("nav.mainNavigation")}
                  >
                    {mobileLinks.map((item) => {
                      const Icon = item.icon;
                      const active = pathname === item.href;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm font-semibold transition-colors hover:bg-accent-subtle-strong hover:text-primary-ink",
                            active && "bg-primary-panel text-primary-ink"
                          )}
                        >
                          <Icon className="size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </nav>

                  <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
                    <p className="font-bold text-foreground">
                      {isMs ? "Santuari Petaling Jaya:" : "PJ Sanctuary Desk:"}
                    </p>
                    <p>
                      {SHELTER_PHONE_DISPLAY} • {t("nav.visitingHours")}
                    </p>
                    <Link
                      href="/pets"
                      onClick={() => setIsMobileOpen(false)}
                      className={cn(buttonVariants(), "mt-2 w-full justify-center")}
                    >
                      {isMs ? "Semua Haiwan" : "Browse All Animals"}
                    </Link>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <PetMatchQuiz open={isQuizOpen} onOpenChange={setIsQuizOpen} />

      {sponsorshipEnabled && (
        <SponsorshipModal open={isSponsorshipOpen} onOpenChange={setIsSponsorshipOpen} />
      )}
    </>
  );
}

function NavDropdown({
  label,
  links,
  active,
  open,
  onOpenChange,
}: {
  label: string;
  links: { href: string; label: string }[];
  active: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openedByHover = useRef(false);
  const openedByKeyboard = useRef(false);
  const pressInside = useRef(false);
  // Read through a ref so the Escape listener avoids re-subscribing when Navbar re-renders.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (open) return;
    openedByHover.current = false;
    openedByKeyboard.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const focusWasInside = wrapperRef.current?.contains(document.activeElement) ?? false;
      onOpenChangeRef.current(false);
      if (focusWasInside) buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onMouseEnter={() => {
        if (open) return;
        openedByHover.current = true;
        onOpenChange(true);
      }}
      onMouseLeave={() => {
        openedByHover.current = false;
        const focused = document.activeElement;
        const onLink = focused !== buttonRef.current && !!wrapperRef.current?.contains(focused);
        if (onLink || (openedByKeyboard.current && focused === buttonRef.current)) return;
        onOpenChange(false);
      }}
      onPointerDown={() => {
        pressInside.current = true;
        const release = () => {
          pressInside.current = false;
          window.removeEventListener("pointerup", release, true);
          window.removeEventListener("pointercancel", release, true);
        };
        window.addEventListener("pointerup", release, true);
        window.addEventListener("pointercancel", release, true);
      }}
      onBlur={(e) => {
        if (!open || pressInside.current) return;
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onOpenChange(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={(e) => {
          const keepHoverOpen = open && openedByHover.current && e.detail > 0;
          openedByHover.current = false;
          if (keepHoverOpen) return;
          openedByKeyboard.current = !open && e.detail === 0;
          onOpenChange(!open);
        }}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 text-left text-sm font-semibold leading-tight text-primary-foreground focus-visible:outline-primary-foreground xl:whitespace-nowrap",
          active && "border-b-2 border-primary-foreground pb-0.5 font-bold"
        )}
      >
        {label}
        <ChevronDown className="size-3.5 opacity-60" aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="absolute top-full left-0 z-50 w-64 pt-2">
          <div className="space-y-0.5 rounded-card border border-border bg-work-panel p-1.5 shadow-brand-md">
            {links.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => onOpenChange(false)}
                className="block rounded-md px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent-subtle-strong hover:text-primary-ink"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
