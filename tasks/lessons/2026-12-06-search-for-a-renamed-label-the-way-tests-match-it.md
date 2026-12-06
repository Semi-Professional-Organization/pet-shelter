# Search for a renamed label the way the tests match it, case-insensitively

**Learned:** 2026-12-06

Moving the language toggle's group name from "Language Selector" to the dictionary's "Language" /
"Bahasa", a `grep "Language Selector"` across `tests/` and `e2e/` found nothing, so the rename
looked safe. `e2e/specs/05_bilingual_navigation.spec.ts` located the toggle by
`{ name: /language selector/i }` — lower case, in a regex — and would have failed every e2e run.
It surfaced only because a later case-insensitive grep went looking for something else.

**Rule:** before renaming an accessible name, `grep -rni` for it across `tests/`, `e2e/` and `src/`
— Testing Library and Playwright match names with `/…/i` far more often than with exact strings.
A rename into a translated dictionary also changes the name per language, so a locator that
must survive the language switch matches both (`/^(language|bahasa)$/i`).
