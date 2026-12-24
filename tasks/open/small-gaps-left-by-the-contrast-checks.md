# Small gaps left by the contrast checks

**Status:** open · opened 2026-12-24 · from the code-review pass of pull request #497, read in the code
unless a line says otherwise. All were rated Low.

1. **The animal cards on `/donate` load after the page.** The browser test does not wait for them, so
   whether their text is measured depends on timing. Waiting for `[data-pet-id]` would close it.
2. **The accent guard in `designSystemGuards.test.ts` skips a class with no tag before it,** so it cannot
   see the files in `src/lib/presentation`.
3. **The same guard treats some parts that hold words as icons:** `CardTitle`, `CardDescription`,
   `DialogTitle`, `DialogDescription` and `AccordionTrigger`.
4. **The receipt guard reads only from where the paper opens.** `DonationQrPanel.tsx` sets `titleSize` and
   `captionSize` above that point, so a themed colour put there passes.
5. **The receipt guard accepts every `receipt-*` colour as text,** the paper white and the pale rule too.
6. **The reset button on `/pets` always takes its own row below 640px,** even where it would fit beside the
   species buttons, because their frame is `w-full`. `grow sm:grow-0` would wrap it only when needed.

**Settles when:** each point is fixed, or the owner declines it here.
