# Filtering the gallery without a server round trip has limits the reviews found

**Status:** open · opened 2026-12-23 · from the reviews of PR #411, all judged Low

1. **An open gallery no longer refreshes its animals.** Each filter change used to render `/pets` on
   the server again, which also fetched the pet list again. Now the list is as old as the page load.
   A visitor who keeps a tab open can see an animal as Available after staff marked it adopted, and
   learns otherwise only when the application is refused.
2. **Safari limits `history.replaceState` (ASSERTED).** WebKit throws a `SecurityError` after about
   100 calls in its rate window. The search box writes the URL on every change with no guard. Not
   observed here; the previous code also wrote history on every change, through the router.
3. **`/pets` with JavaScript off (ASSERTED).** Under `next dev` the page showed only its loading
   spinner. `/pets` and `/pets/[id]` still wrap their client tree in a Suspense boundary, the shape
   that hid the home page's animals. Not checked on a production build.
4. **The e2e request count is weaker than its comment says.** `waitForLoadState("networkidle")`
   returns at once after a `replaceState`, so a request sent late would be missed.
   `countServerRenders` counts any `/pets` request with `_rsc`, which would include a link prefetch
   on a production build, and has no `ceiling:` comment.
5. **Two rules have no test.** No case moves the URL while a write is still pending, so the check
   that clears the pending query could be weakened without a failure. The mocked `useSearchParams`
   subscribes in an effect, so a URL written between a render and its effect is not delivered.
6. **Stale text.** The header comment of `src/lib/domain/petSearch.ts` still says `getPublicPets`
   calls it. `HomeGalleryLoading` in `HomeSections.tsx` has no caller. Two tutorials under `docs/`
   still show a filtered `getPublicPets`.
7. **The home page's build guard is fragile.** A gallery that reads the URL there fails the build only
   while nothing above the page suspends. Adding `src/app/loading.tsx` or a Suspense boundary in the
   layout would remove the guard silently.

**Settles when:** each point is fixed with a test, or accepted and moved to `tasks/decisions/`.
