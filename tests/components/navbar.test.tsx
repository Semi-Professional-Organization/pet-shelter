import { describe, it, expect } from "vitest";
import { fireEvent, screen } from "@testing-library/react";

import { Navbar } from "@/components/layout/Navbar";
import { translations, type Language } from "@/lib/i18n/translations";
import { renderWithLanguage, setupUser } from "./support/render";

/**
 * Tier 4: what the site-wide navbar renders.
 *
 * `nav.sponsorWall` replaced two copies of one label: the navbar's inline
 * "Dinding Penaja Awam" / "Public Sponsor Wall", and the footer's English-only
 * fallback. `footer.test.tsx` pins the footer half; this pins the navbar half.
 *
 * Both languages are compared against the dictionary, not against a literal,
 * so editing either side of the key without the other fails here. What a
 * rendered test cannot see is the navbar going back to inline copy that
 * happens to equal the dictionary today — that is the same label from two
 * sources, and only a source-level guard would catch it. The wider version of
 * that problem, other links whose navbar and footer labels already disagree,
 * is `tasks/open/home-page-copy-is-duplicated-outside-the-dictionary.md`.
 */
const getInvolved: Record<Language, RegExp> = { en: /Get Involved/, ms: /Sertai Kami/ };

describe("the navbar's sponsor-wall link", () => {
  for (const language of ["en", "ms"] as const) {
    const other = language === "en" ? "ms" : "en";

    it(`reads nav.sponsorWall in ${language}`, async () => {
      const user = setupUser();
      renderWithLanguage(<Navbar sponsorshipEnabled />, { language });

      // Hover opens the menu; the click path is pinned separately below.
      await user.hover(screen.getAllByRole("button", { name: getInvolved[language] })[0]);

      // `getAllByRole` throws when nothing matches, so it is the presence check.
      // Containment, because each menu link's name also carries its description.
      const label = translations[language].nav.sponsorWall;
      const links = screen.getAllByRole("link", { name: (name) => name.includes(label) });
      for (const link of links) expect(link).toHaveAttribute("href", "/sponsors");
      expect(screen.queryByText(translations[other].nav.sponsorWall)).not.toBeInTheDocument();
    });
  }
});

/**
 * Sponsorship off (`src/lib/sponsorshipFlag.ts`, and the prop's default): the Sponsor Wall
 * link, the mobile Sponsor button and the "& Sponsor" in the donate label all go.
 */
describe("the navbar with sponsorship off", () => {
  for (const language of ["en", "ms"] as const) {
    it(`shows no sponsor link or label in ${language}`, async () => {
      const user = setupUser();
      renderWithLanguage(<Navbar />, { language });

      await user.hover(screen.getAllByRole("button", { name: getInvolved[language] })[0]);
      await user.click(screen.getByRole("button", { name: translations[language].nav.openMenu }));

      expect(document.querySelector('a[href="/sponsors"]')).toBeNull();
      expect(screen.queryByText(translations[language].nav.sponsorWall)).not.toBeInTheDocument();
      // Desktop and mobile donate links both read the plain label.
      const donateLinks = Array.from(document.querySelectorAll('a[href="/donate"]'));
      expect(donateLinks.length).toBeGreaterThan(0);
      for (const link of donateLinks) {
        expect(link.textContent).toContain(translations[language].nav.donateOnly);
      }
      expect(document.body.textContent ?? "").not.toMatch(/sponsor|taja|penaja/i);
    });
  }
});

/**
 * The desktop dropdowns are disclosures: a button that shows and hides a panel
 * of links. WCAG 2.4.3 asks that closing one with Escape leaves focus on its
 * button rather than dropping it to `<body>`, and that a panel the keyboard
 * has left does not stay open over the page.
 */
describe("the navbar's desktop dropdowns", () => {
  const adoptButton = () => screen.getByRole("button", { name: /Adopt & Foster/ });
  const involvedButton = () => screen.getAllByRole("button", { name: getInvolved.en })[0];

  it("open from the keyboard and return focus to their button on Escape", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");

    await user.tab();
    expect(screen.getByRole("link", { name: /Meet Our Animals/ })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
    expect(adoptButton()).toHaveFocus();
  });

  it("close when focus tabs out of them", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    // Through the panel's three links, then on to the next dropdown's button.
    for (let i = 0; i < 4; i++) await user.tab();

    expect(involvedButton()).toHaveFocus();
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Meet Our Animals/ })).not.toBeInTheDocument();
  });

  it("still toggle shut on a second Enter", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Enter}");
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
  });

  // `user.click` hovers first, as a real mouse must. The hover opens the
  // panel, so a click that toggled would shut it again at once — the menus
  // did exactly that until 2026-12-06.
  it("stay open when clicked after the hover that opened them", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.click(involvedButton());
    expect(involvedButton()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("link", { name: /Volunteer/ }).length).toBeGreaterThan(0);
  });

  it("name the panel they control rather than promising a menu", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    expect(adoptButton()).not.toHaveAttribute("aria-haspopup");
    adoptButton().focus();
    await user.keyboard("{Enter}");

    const panelId = adoptButton().getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId!)).toContainElement(
      screen.getByRole("link", { name: /Meet Our Animals/ })
    );
  });
});

/**
 * Follow-ups from the 2026-12-06 wcag-auditor pass over `NavDropdown`, where
 * mouse and keyboard meet: a panel the hover opened, and a keyboard user.
 */
describe("the navbar's desktop dropdowns, with mouse and keyboard together", () => {
  const adoptButton = () => screen.getByRole("button", { name: /Adopt & Foster/ });

  it("let Enter close a panel that the hover opened", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.hover(adoptButton());
    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");

    adoptButton().focus();
    await user.keyboard("{Enter}");
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
  });

  // WCAG 1.4.13: content that appears on hover can be dismissed without
  // moving the pointer, and without first moving focus into it.
  it("close on Escape even when focus is elsewhere, and leave focus alone", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.hover(adoptButton());
    expect(document.body).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
    expect(document.body).toHaveFocus();
  });

  // Safari, and Firefox on macOS, do not focus a link on click: mousedown
  // blurs the button with no relatedTarget. Closing on that blur removed the
  // panel before the click landed, so the link did nothing.
  it("keep the panel through a mouse press on one of its links", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    const link = screen.getByRole("link", { name: /Meet Our Animals/ });

    fireEvent.pointerDown(link);
    fireEvent.blur(adoptButton(), { relatedTarget: null });
    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerUp(link);
  });

  it("forget a press that ended outside, so Tab still closes them", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    // Press a link, drag off the panel, release outside: no navigation.
    fireEvent.pointerDown(screen.getByRole("link", { name: /Meet Our Animals/ }));
    fireEvent.pointerUp(document.body);

    adoptButton().focus();
    for (let i = 0; i < 4; i++) await user.tab();
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
  });

  // Chrome focuses a button on a mouse click, Safari does not. Focus alone
  // must not decide, or a mouse-opened panel stays open in Chrome only.
  it("close when the mouse leaves after a mouse click opened them", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.click(adoptButton());
    adoptButton().focus();
    await user.unhover(adoptButton());

    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("leave an Escape that something else has already handled alone", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.hover(adoptButton());
    // A dialog's own Escape handler runs first and marks the key as used.
    const dialog = (e: KeyboardEvent) => e.preventDefault();
    window.addEventListener("keydown", dialog, { capture: true });
    await user.keyboard("{Escape}");
    window.removeEventListener("keydown", dialog, { capture: true });

    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");
  });

  it("stay open when the mouse leaves while focus is on their button", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    await user.hover(adoptButton());
    await user.unhover(adoptButton());

    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");
  });

  it("close on a later mouse click, once the hover that opened them has ended", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    await user.hover(adoptButton());
    adoptButton().focus();
    await user.tab();
    await user.unhover(adoptButton());
    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");

    await user.click(adoptButton());
    expect(adoptButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("stay open when the mouse leaves while focus is on one of their links", async () => {
    const user = setupUser();
    renderWithLanguage(<Navbar />, { language: "en" });

    adoptButton().focus();
    await user.keyboard("{Enter}");
    await user.tab();
    const link = screen.getByRole("link", { name: /Meet Our Animals/ });
    expect(link).toHaveFocus();

    await user.hover(adoptButton());
    await user.unhover(adoptButton());

    expect(adoptButton()).toHaveAttribute("aria-expanded", "true");
    expect(link).toHaveFocus();
  });
});

describe("the trimmed public navbar", () => {
  it.each(["en", "ms"] as const)("renders the focused links and actions in %s without UM branding", async (language) => {
    const user = setupUser();
    const dict = translations[language];
    renderWithLanguage(<Navbar />, { language });

    expect(screen.queryByText("Hope for Strays UM")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: dict.nav.bulletinsShort })).toHaveAttribute("href", "/bulletins");
    expect(screen.getByRole("link", { name: dict.nav.transparencyShort })).toHaveAttribute("href", "/transparency");
    expect(screen.getByRole("link", { name: dict.nav.faq })).toHaveAttribute("href", "/faq");
    expect(screen.getByRole("button", { name: dict.nav.matchQuiz })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: language === "en" ? "Sponsor Care" : "Taja Rawatan" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: dict.nav.donateShort })).toHaveAttribute("href", "/donate");

    const adoptBtn = screen.getByRole("button", {
      name: language === "en" ? /Adopt & Foster/ : /Adopsi & Asuh/,
    });
    await user.click(adoptBtn);
    expect(
      screen.getByRole("link", {
        name: language === "en" ? "Meet Our Animals" : "Lihat Haiwan Reskue",
      })
    ).toHaveAttribute("href", "/pets");

    const involvedBtn = screen.getByRole("button", { name: dict.nav.getInvolved });
    await user.click(involvedBtn);
    expect(screen.getByRole("link", { name: dict.nav.needs })).toHaveAttribute("href", "/needs");
    expect(screen.getAllByRole("link", { name: dict.nav.corporateCsr })).toHaveLength(1);
    expect(screen.getByRole("link", { name: dict.nav.corporateCsr })).toHaveAttribute(
      "href",
      "/get-involved#corporate"
    );
  });

  it("merges the desktop Donate focus outline and caps button width for wrapping", () => {
    renderWithLanguage(<Navbar />, { language: "en" });
    const donateLink = screen.getByRole("link", { name: translations.en.nav.donateShort });
    expect(donateLink.className).toContain("focus-visible:outline-primary-foreground");
    expect(donateLink.className).not.toContain("focus-visible:outline-ring");
    expect(donateLink.className).toContain("max-w-full");
  });
});
