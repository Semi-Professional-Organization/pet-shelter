import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

import { Navbar } from "@/components/layout/Navbar";
import { ThemeToggle } from "@/components/providers/ThemeToggle";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { LanguageToggle } from "@/components/providers/LanguageToggle";
import { BulletinFeed } from "@/components/features/bulletins/BulletinFeed";
import { PetChooserCarousel } from "@/components/features/donations/PetChooserCarousel";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import type { Bulletin } from "@/types/bulletin";
import { translations } from "@/lib/i18n/translations";
import { renderWithLanguage, makePet, setupUser } from "./support/render";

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
    titleMs: `Notice ${id}`,
    content: "Body copy.",
    contentMs: "Body copy.",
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

    expect(screen.getByRole("switch", { name: dict.common.darkMode })).toBeInTheDocument();
  });

  // The name says what the switch is and `aria-checked` says whether it is on,
  // so the two never contradict each other (WCAG 4.1.2).
  it("keeps the theme switch's name fixed while its checked state follows the theme", async () => {
    const user = setupUser();
    renderWithLanguage(
      <ThemeProvider defaultTheme="light">
        <ThemeToggle />
      </ThemeProvider>,
      { language }
    );

    const toggle = screen.getByRole("switch", { name: dict.common.darkMode });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    await user.click(toggle);
    expect(screen.getByRole("switch", { name: dict.common.darkMode })).toHaveAttribute("aria-checked", "true");

    await user.click(toggle);
    expect(screen.getByRole("switch", { name: dict.common.darkMode })).toHaveAttribute("aria-checked", "false");
  });

  it("exposes the open mobile menu's links as a navigation landmark named from the dictionary", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language });

    await user.click(screen.getByRole("button", { name: dict.nav.openMenu }));
    const sheet = await screen.findByRole("dialog");

    const nav = within(sheet).getByRole("navigation", { name: dict.nav.mainNavigation });
    expect(within(nav).getAllByRole("link").length).toBeGreaterThan(0);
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

  it("names the mobile menu's close button and shows its hours from the dictionary", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language });

    await user.click(screen.getByRole("button", { name: dict.nav.openMenu }));
    const sheet = await screen.findByRole("dialog");

    expect(within(sheet).getByRole("button", { name: dict.common.close })).toBeInTheDocument();
    expect(within(sheet).getByText(dict.nav.visitingHours, { exact: false })).toBeInTheDocument();
  });

  it("describes the bulletin carousel and its slides from the dictionary", () => {
    renderWithLanguage(
      <BulletinFeed bulletins={[notice("a"), notice("b")]} titleKey="home.bulletinsTitle" layout="carousel" />,
      { language }
    );

    const carousel = screen.getByRole("region", { name: dict.home.bulletinsTitle });
    expect(carousel).toHaveAttribute("aria-roledescription", dict.common.carouselRole);

    const slides = within(carousel)
      .getAllByRole("group")
      .filter((group) => group.hasAttribute("aria-roledescription"));
    expect(slides).toHaveLength(2);
    for (const slide of slides) {
      expect(slide).toHaveAttribute("aria-roledescription", dict.common.slideRole);
    }
  });

  it("names the dialog's built-in close buttons from the dictionary", async () => {
    // The primitive directly: its corner button is on in every dialog on the
    // site (pet details, sponsorship, match quiz), and no caller uses the
    // footer one yet, so no feature component would cover it.
    renderWithLanguage(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>,
      { language }
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("button", { name: dict.common.close })).toHaveLength(2);
  });

  // The footer's visible label is the switch's accessible name, so a
  // speech-input user can say the word they see (WCAG 2.5.3).
  it("labels the footer's theme switch with its accessible name", () => {
    renderWithLanguage(<ThemeToggle showLabel />, { language });

    const toggle = screen.getByRole("switch", { name: dict.common.darkMode });
    expect(screen.getByText(dict.common.darkMode)).toBeInTheDocument();
    expect(screen.getByLabelText(dict.common.darkMode)).toBe(toggle);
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
