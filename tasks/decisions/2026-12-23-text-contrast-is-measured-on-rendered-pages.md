# Text contrast is measured on rendered pages, not only between tokens

**Decided:** 2026-12-23

`designSystemGuards` measures pairs of tokens that somebody listed, so it stayed green while fee
labels, counters, chart labels and a QR warning were below 4.5:1 (#234). Only a browser knows which
ground a text lands on. `e2e/specs/07_contrast_and_phone_width.spec.ts` now runs axe-core on sixteen
public pages in both themes. axe-core was already installed through the ESLint configuration; it is
now also named in `package.json`.

Two source rules stay in the unit guard for text that appears only later: no tone accent on text, and
only receipt inks on receipt paper.

Chosen over listing more token pairs, which would miss the next pair nobody lists.

Three colour choices, made on the owner's go-ahead of 2026-12-23:

- **The bar on `/transparency` holds no numbers.** Neither white, brown nor near-black reads at 4.5:1
  on all five category colours. Each card below the bar states its share.
- **DuitNow's pink marks the frame, the tab and the pill, and the words are in ink.** The pink is 4.22:1
  on white, and changing it would change another organisation's brand colour.
- **The WhatsApp green tokens are deleted.** Nothing used them.
