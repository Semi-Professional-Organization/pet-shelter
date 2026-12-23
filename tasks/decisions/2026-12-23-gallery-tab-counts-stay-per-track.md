# The gallery's tab counts stay per track and do not follow the status filter

**Decided:** 2026-12-23 (#53, point 1)

The owner's choice. With a status selected, the "All" tab can read 5 over a grid of 1: the tabs count
each track's animals before the status filter narrows them. That is intended.

Tabs with nothing in them are hidden, and a status lives in one track only. Counting after the status
filter would empty every track but one, so a visitor with "Pending" selected would see one tab beside
"All" and could not switch to another track without first finding the status select. The count
stays true of the track it labels, and the status select beside it says what narrows the grid.

The other filters do narrow the counts, as before: searching "Luna" shows which tracks Luna is in.

**Not chosen:** status-aware counts, for the reason above; status-aware counts with empty tabs kept,
which would offer tabs that lead to an empty grid.

Pinned by "ignores the status filter, so the tabs that lead out of it stay on screen" in
`tests/components/usePetGalleryController.test.ts`.
