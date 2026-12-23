# Four admin screens say nothing when a server call fails outright

**Status:** ASSERTED · opened 2026-12-23

Read from the code while checking what a database outage does to every admin screen. None was observed
in a browser. All four are older than that work, and each needs the page to open and then one call to
fail, for example when the network drops.

- **Settings (`src/app/admin/settings/ShelterSettingsForm.tsx`).** When `loadShelterSettings` fails, or
  answers `fromDatabase: false`, the form keeps this browser's own copy or the shipped defaults, says
  nothing, and leaves Save enabled. A later save would write those values over the real ones, payment QR
  codes included.
- **Transparency (`src/components/admin/TransparencyEditor.tsx`).** The first load has no `catch`, so its
  spinner would never stop.
- **FAQs (`src/components/admin/FaqDataTable.tsx`).** `run()` has no `catch` inside its transition, so
  publishing, reordering or deleting would replace the whole section with the error page. The bulletin
  table's `run()` does catch.
- **Invitation (`src/app/admin/invite/page.tsx`).** `handleSubmit` has no `catch`, so the form would stay
  on its submitting state. The account may be active by then, and a second try is told the link is not
  valid.

**Settles when:** each screen shows a message for a rejected call, Save stays disabled until the saved
settings have loaded, and a component test covers each.
