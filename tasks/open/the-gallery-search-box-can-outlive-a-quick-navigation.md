# The gallery's search box can outlive a quick navigation

**Status:** open · opened 2026-12-23 · from the two last reviews of the gallery address change, all
judged Low; the code is `useUrlPetFilters` in `src/hooks/usePetGalleryFilters.ts`

1. **Typed text can stay after a link back to `/pets`.** Type a letter and click a menu link to `/pets`
   before Next has delivered that letter to `useSearchParams`. The address becomes `/pets`, but the box
   and grid stay filtered. The effect that drops `written` runs only when `written` or the query changes,
   and here neither does. Clicking the link again does not help; Reset or another filter does. One
   review reproduced it in Chromium on `next dev`. It is older than the address change.
2. **Going back can do the same, within 250 ms of a key.** With "m" delivered and "mi" waiting, going
   back to an entry at `?search=m` leaves "mi" in the box. The waiting write added this case. Seen in a
   script that runs the hook, not in a browser.
3. **A link that opens a new tab switches off the slow-phone protection.** The click listener lets go
   of the addresses the gallery wrote, although the visitor stays. A late render can then put an older
   text back. Seen in a script only.
4. **Two tests are weaker than their names.** "drops a waiting change when the navigation returns to the
   query the hook still has" and "clears the box when a link leads back to the address the typing started
   from" type and navigate inside one `act`. In a browser they are separate events, which is point 1.
5. **A comment says too much.** The one on `written` ends "so a later navigation is never hidden by it".
6. **A key typed after a link click cancels a slow navigation.** The newest action wins, as before the
   change. The comments do not say so.

A likely fix for 1, 2 and 5, not tried: drop `written` in the link and `popstate` listeners too, inside
`startTransition`. For 3: let go only for a click that navigates this tab. Write the failing test first,
with the key and the click in separate `act` calls, and repeat the slow-phone measurement afterwards.

**Settles when:** points 1 to 3 are fixed with tests that fail first, or each is accepted and moved to
`tasks/decisions/`.
