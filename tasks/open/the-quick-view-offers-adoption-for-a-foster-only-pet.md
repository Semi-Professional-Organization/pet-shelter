# The quick view offers adoption for a pet that is foster only

**Status:** open · opened 2026-12-23 · found by the review of PR #412, outside its changes

`PetDetailDialog` enables "Apply to Adopt" from `status.isAdoptable` alone. `PetCard` and
`PetDetailView` use `getPlacementOptions`, which turns adoption off for an Available animal tagged as
needing socialising. `submitApplication` in `src/actions/applications.ts` also checks only
`isAdoptable`, so the server accepts the application. A visitor can open Details on a foster-only
animal and apply to adopt it. Read in the code on `main`; not reproduced in a browser.

**Settles when:** the quick view and the server both use the placement rule, with a test that an
adoption application for a foster-only animal is refused.
