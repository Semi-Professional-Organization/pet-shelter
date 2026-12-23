# Small points left by the pet edit review

**Status:** CONFIRMED · opened 2026-12-24 · read from the code in the review of #335

Three Low findings about an edit whose form waits for the server. No other admin's save is lost in
any of them.

- **Cancel does not cancel a save already sent.** The form stays open while an edit is saved, and
  Cancel only closes it. The edit is still stored, and nothing says so. The fix: while saving, the
  button says "Close", or it waits.
- **A second try after a lost answer can say the wrong thing.** The first try was stored but its answer
  never came. Saving again is refused with "Nothing was saved", although the admin's own text is
  stored. The message shown before it was right: the edit may or may not have been saved. The fix: a
  retry after a lost answer gets its own sentence.
- **A refusal can appear without its form.** If the form was closed while saving, the refusal is shown
  above the table. It says "this form" and does not name the animal, and saving another animal clears
  it. The fix: name the animal, and keep the message until it is dismissed.

**Settles when:** each is fixed, or accepted on record.
