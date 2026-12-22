"use client";

import { SHELTER_PHONE_DISPLAY } from "@/lib/domain/shelterIdentity";
import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Menu,
  HeartHandshake,
  Compass,
  ChevronDown,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
// Dark mode is off for the alpha release; restore with the toggles below.
// import { ThemeToggle } from "@/components/providers/ThemeToggle";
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

  // Dropdown states
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const adoptionLinks = [
    {
      href: "/pets",
      label: isMs ? "Lihat Haiwan Reskue" : "Meet Our Animals",
    },
    {
      href: "/adoption",
      label: isMs ? "Adopsi atau Asuh" : "Adopt or Foster",
    },
    {
      href: "/applications/track",
      label: isMs ? "Semak Status Permohonan" : "Track Application Status",
    },
  ];

  const getInvolvedLinks = [
    ...(sponsorshipEnabled ? [{ href: "/sponsors", label: t("nav.sponsorWall") }] : []),
    {
      href: "/get-involved#volunteer",
      label: isMs ? "Sukarelawan" : "Volunteer",
    },
    {
      href: "/get-involved#corporate",
      label: isMs ? "CSR Korporat & Kolaborasi" : "Corporate CSR & Collaboration",
    },
    {
      href: "/get-involved#corporate",
      label: isMs ? "Kerjasama" : "Partnerships",
    },
  ];

  // "Donate & Sponsor" while sponsorship is on; plain "Donate" while it is off.
  const donateLabel = sponsorshipEnabled
    ? isMs
      ? "Taja & Sumbang"
      : "Donate & Sponsor"
    : t("nav.donateOnly");

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-primary/95 backdrop-blur-md">
        <div className="flex h-16 w-full items-center justify-between px-6 sm:px-8 lg:px-10">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-primary-foreground">
            <div className="flex size-9 items-center justify-center overflow-hidden rounded-mark bg-brand-mark text-primary-foreground shadow-brand-sm ring-1 ring-brand-mark-ring">
              <Image src="/android-icon-192x192.png" alt="" width={36} height={36} className="h-full w-full object-cover" style={{ width: "auto", height: "auto" }} priority />
            </div>
            <div className="flex flex-col">
              <span className="lg:whitespace-nowrap font-heading text-base sm:text-lg font-bold tracking-tight text-primary-foreground leading-tight">
                Hope for Strays <span className="text-primary-foreground text-xs font-bold uppercase tracking-wider">UM</span>
              </span>
              {/*
                The English here is verbatim the hero's `<h1>`, while the Malay
                is a shortened form — one string in two places, translated
                twice, differently. Shortening the English to match was tried
                and reverted: it dropped "& Education", one of the three
                pillars this org names in `HomeOurWorkSection`, which is a
                content decision rather than a deduplication. Tracked in
                `tasks/open/home-page-copy-is-duplicated-outside-the-dictionary.md`.
              */}
              <span className="text-3xs text-primary-foreground font-medium uppercase tracking-wider hidden sm:block">
                {isMs ? "Kewujudan Bersama melalui TNRM" : "Coexistence through TNRM & Education"}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-5 xl:gap-6 lg:flex" aria-label={t("nav.mainNavigation")}>
            <NavDropdown
              label={isMs ? "Adopsi & Asuh" : "Adopt & Foster"}
              links={adoptionLinks}
              active={pathname.startsWith("/applications") || pathname === "/adoption"}
              open={openDropdown === "adoption"}
              onOpenChange={(next) => setOpenDropdown(next ? "adoption" : null)}
            />

            <NavDropdown
              label={isMs ? "Sertai Kami" : "Get Involved"}
              links={getInvolvedLinks}
              active={pathname === "/get-involved"}
              open={openDropdown === "get-involved"}
              onOpenChange={(next) => setOpenDropdown(next ? "get-involved" : null)}
            />

            {/* Top Level: Donate (& Sponsor, while sponsorship is on) */}
            <Link
              href="/donate"
              className={`text-sm font-semibold focus-visible:outline-primary-foreground ${
                pathname === "/donate"
                  ? "text-primary-foreground border-b-2 border-primary-foreground pb-0.5"
                  : "text-primary-foreground"
              }`}
            >
              {donateLabel}
            </Link>

            {/* Top Level: FAQ */}
            <Link
              href="/faq"
              className={`text-sm font-semibold focus-visible:outline-primary-foreground ${
                pathname === "/faq"
                  ? "text-primary-foreground border-b-2 border-primary-foreground pb-0.5"
                  : "text-primary-foreground"
              }`}
            >
              {isMs ? "Soalan Lazim" : "FAQ"}
            </Link>
          </nav>

          {/* Desktop Right Actions */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsQuizOpen(true)}
              className="text-xs font-semibold gap-1.5 h-8 px-2.5 rounded-xl cursor-pointer focus-visible:outline-primary-foreground"
            >
              <Compass className="size-3.5" />
              {isMs ? "Kuiz Keserasian" : "Match Quiz"}
            </Button>

            {/* <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSponsorshipOpen(true)}
              className="text-xs font-semibold gap-1.5 h-8 px-2.5 rounded-xl cursor-pointer"
            >
              <HeartHandshake className="size-3.5" />
              {isMs ? "Taja Haiwan" : "Sponsor Care"}
            </Button> */}

            <LanguageToggle />
            {/* <ThemeToggle /> — off for the alpha release */}
          </div>

          {/* Mobile Menu Trigger & Controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <LanguageToggle showIcon={false} />
            {/* <ThemeToggle /> — off for the alpha release */}
            <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
              <SheetTrigger
                className="inline-flex size-9 items-center justify-center text-primary-foreground hover:bg-muted focus-visible:outline-primary-foreground rounded-xl"
                aria-label={t("nav.openMenu")}
              >
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] bg-card overflow-y-auto">
                <SheetHeader>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="flex size-7 items-center justify-center overflow-hidden rounded-md bg-primary/10 ring-1 ring-border">
                      <Image src="/android-icon-192x192.png" alt="" width={28} height={28} className="h-full w-full object-cover" style={{ width: "auto", height: "auto" }} />
                    </div>
                    <SheetTitle className="font-heading text-base font-bold">Hope for Strays UM</SheetTitle>
                  </div>
                </SheetHeader>
                <div className="flex flex-col gap-3 px-6 py-4">
                  {/* Quick Action Buttons */}
                  <div className={`grid gap-2 pb-2 ${sponsorshipEnabled ? "grid-cols-2" : "grid-cols-1"}`}>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setIsMobileOpen(false);
                        setIsQuizOpen(true);
                      }}
                      className="w-full text-xs font-bold gap-1 rounded-xl cursor-pointer"
                    >
                      <Compass className="size-3" />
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
                        className="w-full text-xs font-bold gap-1 rounded-xl cursor-pointer"
                      >
                        <HeartHandshake className="size-3" />
                        {isMs ? "Taja" : "Sponsor"}
                      </Button>
                    )}
                  </div>

                  {/*
                    Primary Navigation Links. The desktop <nav> is display:none
                    below lg, so this is the page's only navigation landmark
                    there (WCAG 1.3.1). They share a name because they are not
                    normally exposed at once: the open sheet is modal, so Base UI
                    marks the rest of the page aria-hidden, even at lg and up.
                    An audit saw both, briefly, under synthetic 0ms key timing.
                  */}
                  <nav className="space-y-1 border-t border-border pt-3" aria-label={t("nav.mainNavigation")}>
                    <Link
                      href="/pets"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      🐾 {isMs ? "Haiwan Reskue Kami" : "Meet Our Animals"}
                    </Link>
                    <Link
                      href="/adoption"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      🏡 {isMs ? "Adopsi atau Asuh" : "Adopt or Foster"}
                    </Link>

                    <Link
                      href="/donate"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      💖 {donateLabel}
                    </Link>

                    <Link
                      href="/get-involved"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      👥 {isMs ? "Sertai Kami" : "Get Involved"}
                    </Link>

                    <Link
                      href="/faq"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      ❓ {isMs ? "Soalan Lazim" : "FAQ"}
                    </Link>

                    <Link
                      href="/applications/track"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors border-t border-border/40 pt-3 mt-3"
                    >
                      🔍 {isMs ? "Semak Status Permohonan" : "Track Application"}
                    </Link>

                    <Link
                      href="/bulletins"
                      onClick={() => setIsMobileOpen(false)}
                      className="block text-sm font-bold py-2 hover:text-primary-ink transition-colors"
                    >
                      📰 {t("nav.bulletins")}
                    </Link>
                  </nav>

                  {/* Shelter Info */}
                  <div className="mt-4 pt-4 border-t border-border flex flex-col gap-2 text-xs text-muted-foreground">
                    <p className="font-bold text-foreground">{isMs ? "Santuari Petaling Jaya:" : "PJ Sanctuary Desk:"}</p>
                    <p>{SHELTER_PHONE_DISPLAY} • {t("nav.visitingHours")}</p>
                    <Link
                      href="/pets"
                      onClick={() => setIsMobileOpen(false)}
                      className={buttonVariants({
                        className: "w-full mt-2 justify-center text-xs font-bold uppercase tracking-wider rounded-xl",
                      })}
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

      {/* Global Modals from Navbar */}
      <PetMatchQuiz
        open={isQuizOpen}
        onOpenChange={setIsQuizOpen}
      />

      {sponsorshipEnabled && (
        <SponsorshipModal
          open={isSponsorshipOpen}
          onOpenChange={setIsSponsorshipOpen}
        />
      )}
    </>
  );
}

/**
 * One desktop nav dropdown: a disclosure, meaning a button that shows and hides
 * a panel of links (not an ARIA menu, so no `aria-haspopup`).
 *
 * - Escape closes it from anywhere on the page, so a panel the hover opened
 *   can be dismissed without moving the pointer (WCAG 1.4.13), unless
 *   another handler (a dialog's) has already used the key. Focus goes back
 *   to the button only if it was inside the dropdown (WCAG 2.4.3).
 * - Focus leaving the wrapper, by Tab or a click elsewhere, closes it. A
 *   press inside does not: Safari and macOS Firefox do not focus a link on
 *   click, so mousedown blurs the button with no `relatedTarget`, and closing
 *   then would remove the link before its click landed. The press is
 *   forgotten when the pointer is released or cancelled anywhere.
 * - The pointer leaving closes it, unless a keyboard user is in it: focus on
 *   one of its links, or on its button after Enter or Space opened it. Focus
 *   on the button alone does not count, because Chrome focuses a button on
 *   a mouse click and Safari does not.
 * - Hover opens it, and the mouse click that follows that hover keeps it
 *   open. A mouse has to enter the button before it can click it, so without
 *   `openedByHover` the click would toggle shut the panel the hover had just
 *   opened. Enter and Space send a click with `detail` 0, so they still
 *   toggle, even with the pointer resting on the button.
 */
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
  // Read through a ref so the Escape listener below need not re-subscribe on
  // every Navbar render, where `onOpenChange` is a new arrow each time.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  // A hover's or a keypress's claim lasts only as long as the panel it opened.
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
        className={`inline-flex items-center gap-1 text-sm font-semibold focus-visible:outline-primary-foreground cursor-pointer ${
          active ? "text-primary-foreground font-bold" : "text-primary-foreground"
        }`}
      >
        {label}
        <ChevronDown className="size-3.5 opacity-60" />
      </button>

      {open && (
        <div id={panelId} className="absolute top-full left-0 w-64 pt-2 z-50">
          <div className="border border-border bg-card shadow-lg p-2 rounded-2xl space-y-1">
            {links.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => onOpenChange(false)}
                className="block px-3 py-2.5 text-sm font-semibold text-foreground rounded-xl hover:bg-muted/70 transition-colors"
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
