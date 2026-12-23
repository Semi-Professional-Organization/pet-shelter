# Small points left by the pet edit review

**Status:** CONFIRMED · opened 2026-12-24 · read from the code in the review of #335

Five Low findings about an edit whose form waits for the server. No other admin's save is lost in
any of them.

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

**Settles when:** each is fixed, or accepted on record.
