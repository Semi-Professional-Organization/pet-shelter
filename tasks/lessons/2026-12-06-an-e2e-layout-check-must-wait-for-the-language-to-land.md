# An e2e layout check in Malay must wait for the language to land before it measures

**Learned:** 2026-12-06

The new "desktop header at 1024px" e2e cases set `hope_for_strays_lang` in localStorage and
measured the header right after `page.goto("/")`. Run against the header *without* its fix, the
Malay case still passed: `LanguageProvider` applies the stored language after hydration, so the
test had measured the English header twice. Adding
`await expect(page.locator("html")).toHaveAttribute("lang", language)` before measuring made the
unfixed header fail (`Expected: true, Received: false`) and the fixed one pass.

**Rule:** any browser test that depends on the stored language waits for `<html lang>` to equal it
before asserting. And a new layout test is not done until it has been seen failing against the
code it guards — revert the fix, run it, restore.
