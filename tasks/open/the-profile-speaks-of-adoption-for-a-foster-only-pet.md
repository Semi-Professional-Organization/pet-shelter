# Two texts on the profile still speak of adoption for a foster-only pet

**Status:** open · opened 2026-12-23 · found while settling the pet status guards, read from the code

An Available animal tagged "Needs Socialising" is open to foster only. Its profile offers no adoption
form, but two texts do not know that:

1. "WhatsApp Us" opens a message that says "I am interested in inquiring about adopting"
   (`src/hooks/usePetDetailViewController.ts`). The share title says "Adopt" too.
2. The data for search engines gives the adoption fee as an offer that is in stock
   (`src/app/pets/[id]/page.tsx`, `availability`), from the status alone.

Neither lets anyone submit an application.

**Settles when:** both follow `getPlacementOptions`, or the owner accepts them as they are.
