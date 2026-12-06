# WCAG findings that predate the blue recolour

**Status:** open · opened 2026-10-28

The `wcag-auditor` pass over the 2026-10-28 home recolour found these. None was caused by it, so
they were recorded rather than fixed (the three it did cause — dark-mode header text, dark-mode
focus on the bar and on filled buttons, the light scrollbar thumb — were fixed the same day).
Measured with Playwright against the dev server; details in that session's audit report.

Still open:

- **Leftover English and two low findings**, from the 2026-12-06 `wcag-auditor` pass (live DOM,
  en and ms; none caused by that day's diff):
  - English-only in the Malay chrome: `ui/sheet.tsx` sr-only "Close"; `ui/carousel.tsx`
    `aria-roledescription` "carousel" / "slide"; the mobile sheet's hours line in `Navbar.tsx`
    ("Tue–Sun: 10AM–5PM"); the footer theme label "Dark" / "Light" in `ThemeToggle.tsx`.
  - The theme switch's name flips with its state ("Switch to light mode", switch, on) — WCAG 4.1.2;
    a fixed name ("Dark mode") with `aria-checked` carrying the state is the fix.
  - Below `lg` the page has no navigation landmark: the desktop `<nav>` is hidden and the sheet's
    links are plain `<div>`s — WCAG 1.3.1; wrap them in `<nav aria-label={t("nav.mainNavigation")}>`.

Closed 2026-12-06:

- Header overflow — owner's rule: two-line labels are fine, three are not. "Where Your Money
  Goes" left the desktop nav (still in the footer), and the brand name no longer wraps (it pushed
  "Hope for Strays" out of the top of the bar in Malay at 1024–1048px). Labels now peak at two
  lines from 1024px in both languages, so the `lg` breakpoint stays. Pinned by the "desktop header
  at 1024px" cases in `e2e/specs/05_bilingual_navigation.spec.ts`.
- Nav dropdowns drop focus on Escape — `NavDropdown` in `Navbar.tsx`: Escape returns focus to the
  button, focus leaving closes the panel, `aria-controls` replaces `aria-haspopup`; Escape also
  dismisses a hover-opened panel from anywhere (1.4.13). Pinned in `tests/components/navbar.test.tsx`.
- Hero cut-outs float forever — moot: the float animation went with the cut-outs in 04b9ae9 and
  did not come back when de2e991f restored them (no `float`/`animate-` in `Hero.tsx` or
  `globals.css`).
- Logo alt repeats the link text — both navbar logos are `alt=""`.
- English-only control names — moved into the dictionary with Malay: nav landmark, menu trigger,
  theme switch, language group, bulletin carousel arrows (`label` prop on `CarouselPrevious` /
  `CarouselNext`), the donate page's pet chooser; EN/BM options carry `lang`. Pinned by
  `tests/components/chromeLabelsBilingual.test.tsx`.

**Settles when:** each item is fixed or consciously accepted by the owner.
