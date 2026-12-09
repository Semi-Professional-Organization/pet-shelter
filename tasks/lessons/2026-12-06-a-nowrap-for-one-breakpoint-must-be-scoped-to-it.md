# A nowrap added to fix one breakpoint must be scoped to that breakpoint

**Learned:** 2026-12-06

To stop the brand name wrapping out of the 64px header at 1024px in Malay, `whitespace-nowrap` went
onto the brand title in `Navbar.tsx` — unprefixed, though the element renders at every width. It
was measured at 1024–1500px only. The wcag-auditor then found that at 320px (and so at 400% zoom)
the header outgrew the page by 57px and pushed the menu button off-screen (WCAG 1.4.10). The
committed e2e case only ran at 1024px, so it passed. `lg:whitespace-nowrap` fixed it, and an e2e
case at 320px now pins it.

**Rule:** a layout fix aimed at one breakpoint carries that breakpoint's prefix, and is measured at
320px as well as at the width it was for, before it is called done.
