# The litter box icon is a cat outline, even on a dog's page

**Status:** open · opened 2026-12-23 · carried over from the closed entry on free-text pet tags (#243)

`LitterBox` in `src/components/icons/pet-icons.ts` is drawn from the top of Lucide's `cat` outline
over a tray. The owner decided on 2026-10-30 that litter box training counts for either species, so a
dog tagged "Litter Box Trained" shows a cat's head in its Training row. The tag work in #243 did not
touch icons, and this line would otherwise have been lost when that entry was deleted.

**Settles when:** the icon is species-neutral, or the owner accepts the cat outline for both species
and this is moved to `tasks/decisions/`.
