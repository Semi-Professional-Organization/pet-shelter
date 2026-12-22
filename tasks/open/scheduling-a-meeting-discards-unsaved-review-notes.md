# Scheduling a meeting discards review notes typed but not saved

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 12 of PR #334, read in the code

In the review dialog, notes typed on the Review tab and not saved are dropped, without a warning,
when a meet and greet is then scheduled from its own tab: the dialog closes on success and resets
when it is next opened. `main` does the same. PR #334 keeps the dialog open in that case after a home
visit, which writes no notes. Scheduling appends a meeting line to the notes, so keeping its dialog
open would let the next save replace that line with the text typed before it.

**Settles when:** notes typed before scheduling are kept and saving them keeps the meeting line, or
the reviewer is warned first, with a component test.
