# Small points left by the review of the four silent admin screens

**Status:** ASSERTED · opened 2026-12-24 · read from the code by two reviewers, not reproduced

All are Low. None can overwrite a saved setting. Found while reviewing the fix for #433.

- **The test email tool is off with the rest of the settings form** while the settings load or cannot be read,
  though it needs none of them (`src/app/admin/settings/ShelterSettingsForm.tsx`).
- **A failed settings read is logged nowhere in production:** the server logs a failed read in development only.
- **The transparency editor's load message can be dismissed**, and then nothing says the ledger did not load.
- **A transparency save whose re-read fails** shows "Could not reach the server" and does not say that the save
  itself went through (`src/components/admin/TransparencyEditor.tsx`, `run`).
- **Older than the fix:** `updateShelterSettings` reads the "before" values through the reader that falls back to
  the defaults. If that read fails and the save then works, the audit entry records blank previous QR codes.

**Settles when:** each point is fixed, or moved to `tasks/decisions/` as accepted.
