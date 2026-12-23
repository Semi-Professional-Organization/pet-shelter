# The docs index still offers LHDN tax receipts

**Status:** OBSERVED · opened 2026-12-23 · found by the second review of #485

The shelter has no tax exemption approval, so it cannot issue tax receipts. #485 took that claim out
of the README. Two other documents still make it:

- `docs/README.md` describes Backend Module 02 as covering "LHDN Sec 44(6) tax e-receipts", and
  Tutorial 04 as an "LHDN Tax Export".
- `docs/tutorials/TUTORIAL_BE_02_PERSONALIZED_SPONSORSHIP_ENGINE.md` teaches a "statutory LHDN
  Subsection 44(6) tax receipt generator" and has no note at the top that it is out of date.

These are developer documents. No donor sees them, but a developer could rebuild the feature from
them.

**Settles when:** the index lines drop the tax claim and the tutorial opens with a note that points
to the current receipt rules.
