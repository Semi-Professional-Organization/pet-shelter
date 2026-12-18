# A store callback called after an await acts on the render that made it

**Learned:** 2026-12-16

`usePetStore`'s mutators were `useCallback(…, [pets, savePets])` and read `pets` from their
closure. The admin table calls them from a Server Action's `.then`, which holds the functions of
the render in which the save started. So swapping a new pet's temporary id for the stored one
looked for the temporary row in a list that predated it, found nothing, and quietly did nothing.
Every rollback in that controller had the same shape: it wrote back the list as it was before any
change made while the request was in flight.

Nothing failed, because the mutators return `false` and nobody checked. A test that read
`localStorage` after the swap failed against the closure version and passed once the mutators read
the latest list through a ref that `savePets` keeps current. The mutation was checked: taking the
ref read out of `replacePet` turns the test red.

**Rule:** a hook function that can be called from an async continuation must read state through a
ref (or a functional `setState`), not through its closure. When adding a post-await call to an
existing hook, check its dependency list first. `[state]` means a later call sees a past state.
