# Small points left by the review of the four silent admin screens

**Status:** ASSERTED · opened 2026-12-24 · read from the code by two reviewers, not reproduced

All are Low. None can overwrite a saved setting. Found while reviewing the fix for #433.

- **A database failure still draws an empty ledger.** In production `readTransparencySnapshot` answers a failed
  query with an empty `unavailable` snapshot and success, so `src/components/admin/TransparencyEditor.tsx` shows
  its "could not be read" warning with "No expenses recorded yet" and a usable form below it. Only a call that
  was rejected or refused hides the tabs. After dismissing that message, nothing says the load failed.
- **The settings form does not show that it is loading.** "Loading the saved settings…" is for screen readers
  only, so a slow load looks like a greyed-out form for no reason.
- **The test email tool is off with the rest of the form** while the settings load or cannot be read, though it
  needs none of them (`src/app/admin/settings/ShelterSettingsForm.tsx`).
- **A failed settings load is logged nowhere in production:** the form drops the error, and the server logs a
  failed read in development only.
- **The FAQ message says "refresh and try again"** after a call that may have been applied. Repeating "Move up"
  moves the entry twice. The bulletin and member tables say to check first.
- **A transparency save whose re-read fails** shows "Could not reach the server" and does not say that the save
  itself went through.
- **A comment is wrong:** `settingsFromRow` in `src/lib/server/settingsRepository.ts` says the remaining settings
  have no column. The mail key, the sender and most storage options have one that this file never reads or writes.
- **Two tests are looser than they look.** `settingsLoadCoversWhatSaveWrites.test.ts` compares with `toEqual`,
  which ignores a key whose value is `undefined`. In `emptyReadersAreAnswers.test.ts` only the failed read runs
  with strict persistence off.
- **Older than the fix:** `updateShelterSettings` reads the "before" values through the reader that falls back to
  the defaults. If that read fails and the save then works, the audit entry records blank previous QR codes.

**Settles when:** each point is fixed, or moved to `tasks/decisions/` as accepted.
