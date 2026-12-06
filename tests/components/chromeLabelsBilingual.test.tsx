import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

import { Navbar } from "@/components/layout/Navbar";
import { ThemeToggle } from "@/components/providers/ThemeToggle";
import { LanguageToggle } from "@/components/providers/LanguageToggle";
import { BulletinFeed } from "@/components/features/bulletins/BulletinFeed";
import { PetChooserCarousel } from "@/components/features/donations/PetChooserCarousel";
import type { Bulletin } from "@/types/bulletin";
import { translations } from "@/lib/i18n/translations";
import { renderWithLanguage, makePet } from "./support/render";

/**
 * Tier 4: the accessible names of the site's controls follow the page language
 * (WCAG 3.1.2). These labels are never seen, only heard, so the Malay site read
 * them out in English until they moved into the dictionary.
 *
 * Every case renders in both languages and compares against the dictionary, so
 * a label that falls back to a literal fails in whichever language it is not.
 */
const languages = ["en", "ms"] as const;

// Embla observes its slides, and jsdom has no IntersectionObserver. Only the
// arrows' names are under test here, so an observer that never fires is enough.
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
  );
});

function notice(id: string): Bulletin {
  return {
    id,
    title: `Notice ${id}`,
    content: "Body copy.",
    category: "announcement",
    targetPage: "all",
    mediaType: "none",
    isPinned: false,
    publishedAt: "2026-09-01",
    authorName: "Shelter Team",
  };
}

describe.each(languages)("control labels in %s", (language) => {
  const dict = translations[language];

  it("names the navbar's landmark and menu button from the dictionary", () => {
    renderWithLanguage(<Navbar />, { language });

    expect(screen.getByRole("navigation", { name: dict.nav.mainNavigation })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dict.nav.openMenu })).toBeInTheDocument();
  });

  it("names the theme switch from the dictionary", () => {
    renderWithLanguage(<ThemeToggle />, { language });

    // Light is the default theme in the test environment, so the switch offers dark.
    expect(screen.getByRole("switch", { name: dict.common.switchToDark })).toBeInTheDocument();
  });

  it("names the language group from the dictionary", () => {
    renderWithLanguage(<LanguageToggle />, { language });

    expect(screen.getByRole("group", { name: dict.common.languageSelector })).toBeInTheDocument();
  });

  it("names the bulletin carousel's arrows from the dictionary", () => {
    renderWithLanguage(
      <BulletinFeed bulletins={[notice("a"), notice("b")]} titleKey="home.bulletinsTitle" layout="carousel" />,
      { language }
    );

    expect(screen.getByRole("button", { name: dict.bulletins.previousNotice })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dict.bulletins.nextNotice })).toBeInTheDocument();
  });

  it("names the pet chooser's track and scroll buttons from the dictionary", () => {
    renderWithLanguage(
      <PetChooserCarousel pets={[makePet({ id: "pet-001" })]} selectedPetId="general" onSelectPet={() => {}} />,
      { language }
    );

    expect(screen.getByRole("region", { name: dict.common.petSelectionCarousel })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dict.common.scrollLeft })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dict.common.scrollRight })).toBeInTheDocument();
  });
});

describe("the language toggle's options", () => {
  // Each option names its language in that language ("Tukar ke Bahasa
  // Malaysia" on the English site), so each carries its own `lang` for a
  // screen reader to pronounce it correctly (WCAG 3.1.2, language of parts).
  it("marks each option with the language it switches to", () => {
    renderWithLanguage(<LanguageToggle />, { language: "en" });

    expect(screen.getByRole("button", { name: "EN" })).toHaveAttribute("lang", "en");
    expect(screen.getByRole("button", { name: "BM" })).toHaveAttribute("lang", "ms");
  });
});

describe("the navbar logo", () => {
  // The logo sits inside a link whose text already says "Hope for Strays", so
  // alt text would make a screen reader say the name twice (WCAG 1.1.1).
  it("is decorative, so the link is named once by its text", () => {
    renderWithLanguage(<Navbar />, { language: "en" });

    const home = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "/");
    expect(home).toBeDefined();
    expect(within(home!).queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByAltText("Hope for Strays")).not.toBeInTheDocument();
  });
});
