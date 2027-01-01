# A pet profile that differs in the browser now redraws the whole page

**Status:** open · opened 2026-12-23 · Low, from a review of the gallery address change; a second
review reports seeing it with the browser's clock set 400 days ahead

`usePetDetailViewController` takes the pet from `usePetStore` when that holds one with the same id, and
from the server's copy otherwise. The browser's store starts from its saved copy or the bundled
`pets.json`, and works out ages as of now. So its first render can differ from the prerendered page:
another age, or another status.

React then drops the served markup and draws again. That fault is older than the change. What changed is
how much is drawn again: the Suspense boundary around the profile used to limit it to the profile, and
that boundary is gone because it hid the animal when scripts are off.

The server's copy is the record; the store is left over from before the database. Reading only the
server's copy would remove the difference.

**Settles when:** a public profile no longer reads the browser's store, or the redraw is accepted and
moved to `tasks/decisions/`.
