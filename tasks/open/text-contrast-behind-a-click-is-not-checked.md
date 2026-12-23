# Text contrast behind a click, and in admin tables, is not checked

**Status:** open · opened 2026-12-23

`e2e/specs/07_contrast_and_phone_width.spec.ts` measures the text contrast of the public pages as they
load, in both themes. It does not see:

- dialogs, menus, and hover and selected states. The pet, donation and application dialogs and tabs were
  measured by hand on 2026-12-23, and what failed was fixed. Hover states were not measured.
- the admin area. Applications, pets, audit, transparency and settings were measured by hand that
  day with no failures. The members, FAQ, bulletin and donation tables were not measured with rows in
  them, because the app was running without a database.
- text over a photo, which axe-core cannot judge.

**Settles when:** those admin tables are measured with rows in both themes and pass, and the check opens
the main dialogs, or the owner declines that here.
