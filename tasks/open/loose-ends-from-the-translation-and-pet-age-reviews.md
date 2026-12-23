# Loose ends from the reviews of the translation and pet age changes

**Status:** open · opened 2026-12-23

Five Low findings, each confirmed by reading the code.

- **The typing test would miss a wide key type.** `tests/unit/translationKeyTyping.test.ts` checks that
  `t` takes `TranslationKey`. If a dictionary section became `Record<string, string>`, `TranslationKey`
  would accept any text under it and the test would still pass. A line asserting that an unknown key is
  refused closes it.
- **The comment on `petAgeLabel` promises too much** (`src/lib/domain/petAge.ts`). It says the English age
  is the one the server sent and that the two languages differ for some hours at most. The pet page can
  show the browser store's copy, whose age is worked out from the browser's clock. The page is also
  prerendered with no refresh interval, so its English age can be weeks old while the Malay one is
  current.
- **A test comment names the wrong component.** `tests/components/petAgeMalay.test.tsx` says the quick view
  reaches the server actions. Only the pet page does, and it also reaches one that is not mocked there.
- **The unread-key test lists its three exceptions by hand** (`translationKeysHaveReaders.test.ts`). They
  repeat `TRAINING_KINDS` in `src/lib/domain/petTraining.ts`. A kind removed there would leave its key
  unread and the test passing. Building the list from `TRAINING_KINDS` closes it.
- **A navbar test looks for a label the navbar never had.** `tests/components/navbar.test.tsx` checks that
  the top bar has no "Sponsor Care" button. The navbar's own label is "Sponsor" / "Taja", so a sponsor
  button could come back unseen. The test was as blind before.

The stale English age is the one worth a real fix: a `revalidate` on the pet page, or working out both
languages' ages in the browser after the first render.

**Settles when:** the test line is added, the exceptions come from `TRAINING_KINDS`, the navbar test
looks for the real label, the two comments say what the code does, and the stale English age is fixed or accepted on record.
