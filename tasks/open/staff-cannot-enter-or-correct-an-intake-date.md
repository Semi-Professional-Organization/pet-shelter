# Staff cannot enter or correct a pet's intake date

**Status:** open · opened 2026-12-23 · found while settling issue 111

The admin pet form (`src/components/admin/PetFormDialog.tsx`) has no control for the intake date.
A new pet gets the day its form was opened, and an edit sends the stored value back unchanged. So
an animal recorded a week after it arrived shows the wrong day as "Rescue Intake Date" on its public
page, the generated medical timeline counts from that day, and nobody can correct it in the app.
A form opened before midnight and saved after it records the day before, and refuses an animal born
since midnight until it is closed and opened again (read from the code).

A field would raise these questions:

- `intakeDate` is only checked for four characters, so a stored value that is not `YYYY-MM-DD`
  would show as blank in a date input. Production had none on 2026-12-23 (8 pets).
- The form refuses a birthday after the intake date. With a field, that rule needs a line of help
  for an animal born at the shelter:
  `tasks/decisions/2026-12-23-a-birthday-after-the-intake-date-stays-refused.md`.
- Whether a future intake date is allowed.

**Settles when:** staff can enter and correct the intake date, or the owner decides the day of entry
is what the field should hold.
