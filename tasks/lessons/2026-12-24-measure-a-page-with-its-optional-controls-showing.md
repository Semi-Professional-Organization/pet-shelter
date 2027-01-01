# Measure a page with its optional controls showing

**Learned:** 2026-12-24

`/pets` was declared to fit a 320px phone, with a test, after it was opened as it loads. A chosen filter
adds a reset button to the same row, and the page was then 361px wide in English and 414px in Malay
(#497). The test, the screenshots and the closed ledger entry had all looked at the one state without it.

**Rule:** before saying that a page fits, list what its controls can add to a row, and measure it with
those showing. A link that opens the page in that state, such as `/pets?type=foster`, makes it a test case.
