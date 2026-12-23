# Small points left by the pet edit review

**Status:** CONFIRMED · opened 2026-12-24 · read from the code in the review of #335

Eleven Low findings about an edit whose form waits for the server, and what is said around it. No other
admin's save is lost in any of them.

- **Closing the form does not cancel a save already sent.** The form is locked while an edit is saved,
  its Cancel button included, but the dialog's X, Escape and a click outside still close it. The edit
  is still stored, and nothing says so. The fix: say so on the table.
- **A second try after a lost answer can say the wrong thing.** The first try was stored but its answer
  never came. Saving again is refused with "Nothing was saved", although the admin's own text is
  stored. The message shown before it was right: the edit may or may not have been saved. The fix: a
  retry after a lost answer gets its own sentence.
- **A refusal can appear without its form.** If the form was closed while saving, the refusal is shown
  above the table. It says "this form" and does not name the animal, and saving another animal clears
  it. The fix: name the animal, and keep the message until it is dismissed.
- **A refusal because the animal was archived hides it.** The row takes the archived copy, and the
  default filter shows active animals only. The message says to open the animal again, and it is no
  longer in the list. The fix: say that it was archived.
- **A failed second read hides the refusal.** When a write matches nothing, the action reads the animal
  again to send its stored copy. If that read fails, the form shows the read's error, which does not
  say that nothing was saved. The fix: refuse without the copy.
- **An answered write sends the table back to its first page.** Each new copy of a row resets the paging,
  so an admin who changed a status and pressed Next before the answer came is put back on page 1. The
  fix: turn off the table's own page reset, and reset it where a filter changes.
- **The refusal says "after you opened this form".** The version compared is the table row's, so the
  change may be older than the form: made after the page loaded. The fix: say "since this page loaded".
- **A screen reader is not told that a save is running.** The locked form leaves the accessibility tree,
  its "Saving..." button included. The fix: a status line in the dialog, outside the form.
- **A refused status change still says "Reload and try again".** The refusal brings the stored animal,
  and the row shows it at once, so a reload only clears the search and the filters. The fix: say that
  the row is now current.
- **Two comments name the wrong parser.** `src/lib/domain/petEdit.ts` and `src/lib/validations/pet.ts`
  say the admin form parses with `petFormSchema`, which fills defaults. It uses `petEditSchema`, which
  fills none, so the table's new row does need the defaults in `buildNewPet`.
- **A comment in `src/lib/domain/petAge.ts` names a caller that is gone.** The one above the age
  spellings says a browser's saved copy can still reach the parser. Nothing reads such a copy since
  #307, and the app never reaches the parser with a real animal.

**Settles when:** each is fixed, or accepted on record.
