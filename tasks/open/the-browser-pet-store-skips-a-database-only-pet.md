# The browser pet store skips an edit to a pet it does not hold

**Status:** open · opened 2026-11-12 · found while settling #212

The admin pet table (`src/hooks/usePetTableController.ts`) shows `initialPets` from the server, but
it also writes each edit to `usePetStore` (`src/lib/client/petStore.ts`). The store acts on its own
list, which comes from `localStorage` or the `src/data/pets.json` fixture. So for an animal that
exists only in the database, the store's `updatePet` finds no row and returns `null`, and nothing
reports it. The rollback's `replacePet(prevPet)` does nothing for the same reason. The table's
optimistic row is unaffected: since #212 it is built with the shared `mergePetEdit`.

A related hazard in the same store: `mergePetEdit` reads `existing.medical` and
`existing.compatibility` without a guard, so it throws on a stored pet that lacks either object
when the edit also omits one of that object's flags (probed in review round 3: a full dialog form
on such a pet does not throw). Only an unvalidated `localStorage` entry could hold such a pet. The store parses the saved JSON
without validating it, and none is known to exist.

A third: the public profile prefers the store's copy over the server's
(`usePetDetailViewController`, `pets.find(...) || initialPet`), and nothing refreshes the store
from the server. Since #212 the store's copy carries the gallery and donation QR an admin saved in
that browser, so on that one browser a QR later replaced or cleared from another device keeps being
offered. Before #212 the store's copy carried the QR it was seeded with, which was stale the other
way.

A fourth: on mount the store replaces its list with the saved one as stored, so a pet saved before
2026-10-14 loses the birthday, age and band derived for the first render (probed 2026-12-23). The Malay site then
reads its age text again (`petAgeLabel`), and the English site shows that text as typed. The comment
on `EARLIEST_DATE` in `src/lib/domain/petAge.ts` still names only the store's initializer as a way in.

**Seen live on 2026-12-23, and wider than the gallery and QR.** With no saved copy the store holds the
bundled `src/data/pets.json`, so for the eight animals whose ids match it, every visitor's profile page
shows the bundled record instead of the database's. Each of the eight records has a fee from RM 80 to
RM 180, and each page shows "Free (RM 0)". A staff edit to one of them does not reach its page. The
match quiz reads the same store (`usePetMatchQuizController`), so it only ever suggests bundled animals.

**Settles when:** the mount effect derives ages as the initializer does; the store's edits apply to
the pets the table shows, or the table stops writing to
the store, and a `localStorage` entry is validated (or the merge tolerates a missing nested object)
before it reaches `mergePetEdit`; and the public profile and the match quiz show the server's
copy.
