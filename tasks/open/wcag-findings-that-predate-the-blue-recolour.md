# WCAG findings that predate the blue recolour

**Status:** open · opened 2026-10-28

The `wcag-auditor` pass over the 2026-10-28 home recolour found these. None was caused by it, so
they were recorded rather than fixed (the three it did cause — dark-mode header text, dark-mode
focus on the bar and on filled buttons, the light scrollbar thumb — were fixed the same day).
Measured with Playwright against the dev server; details in that session's audit report.

Still open:

- **Two low findings**, from the 2026-12-06 `wcag-auditor` pass (live DOM,
  en and ms; none caused by that day's diff):
  - The theme switch's name flips with its state ("Switch to light mode", switch, on) — WCAG 4.1.2;
    a fixed name ("Dark mode") with `aria-checked` carrying the state is the fix.
  - Below `lg` the page has no navigation landmark: the desktop `<nav>` is hidden and the sheet's
    links are plain `<div>`s — WCAG 1.3.1; wrap them in `<nav aria-label={t("nav.mainNavigation")}>`.

The five original findings were fixed on 2026-12-06 (`feature/frontend`, see that day's stream in
`tasks/todo.md`); only the items above remain.
The English-only Malay chrome (sheet "Close", carousel/slide role descriptions, the mobile sheet's
hours line, the footer theme label) was fixed on 2026-12-10 on `fix/malay-chrome-labels`.

**Settles when:** each item is fixed or consciously accepted by the owner.
