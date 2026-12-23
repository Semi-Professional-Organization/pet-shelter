# The match quiz opened from the menu ends in buttons that go nowhere

**Status:** open · opened 2026-12-23 · observed in a component test, not in a browser

The match quiz ends with "Full Profile" and "Apply to Adopt" on each match. On the pets page they work.
Opened from the menu, both only close the quiz: the visitor stays on the page they were on, and the
matches are gone. `src/components/layout/Navbar.tsx` shows `PetMatchQuiz` without `onSelectPet` or
`onApplyForPet`, and `usePetMatchQuizController` then has nothing to do after closing.

The fix is small: without a handler, go to `/pets/<id>`, whose page has the adoption form.

**Settles when:** both buttons reach the matched animal's page from the menu, pinned by a test that
opens the quiz from the menu.
