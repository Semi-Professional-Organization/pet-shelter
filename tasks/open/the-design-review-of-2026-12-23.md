# The design review of 2026-12-23 graded the site B- and the admin portal C+

**Status:** open · opened 2026-12-23

Two independent reviewers, one judging screenshots and code, one counting patterns. Scores use
Nielsen's ten heuristics: public site 24/36, admin portal 23/40. Not started unless marked.

1. Done: a status is now changed only in the review dialog, whose save button and email box the row's
   menu did not have.
2. **Text fields do not look like fields.** The bottom rule in `src/components/ui/input.tsx` is
   about 1.26:1 on white. `docs/design-system.md` asks for underlines, so the guide changes too.
3. **Admin tables on a phone** hide the status and the actions off the right edge. Applications now
   turns each row into a card; the other admin tables do not yet.
4. **The home headline says "TNRM"** without explaining it. The words are the owner's to approve.
5. **The pet filters** push the first animal below the first phone screen.
6. **The pet page** has three competing buttons, and sponsoring outranks adopting.
7. **Small capitals:** `Label`, dialog titles and 163 other uses, with 12px buttons.
8. **The sidebar is one flat list of nine.** Its labels were shortened on 2026-12-23; grouping it
   is open. The order of the sections also decides where a member lands after signing in.
9. **The donations screen** has a squashed icon, no main heading and raw stored values.
10. **The donation form's steps** are numbered 1, none, 3, 4, 5, and ask for payment before details.
11. **38 of 42 spinners** ignore the reduced-motion setting.

Items 5, 6, 9 and 10 touch files that pull request #354 is changing.

The Low points left by the code-review pass on pull request #450 are fixed.

**Settles when:** each item is fixed, or the owner declines it here.
