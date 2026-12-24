# Small access points on the donate and pets pages

**Status:** open · opened 2026-12-24 · from the interface review of pull request #497. All are older than
that change. Measured in Chromium by the reviewer unless a line says otherwise.

1. **The species buttons on `/pets` do not say which one is chosen** (no `aria-pressed`), and their group
   label is English in Malay. The tabs above them do both. Read in `PetGallery.tsx`.
2. **Keyboard focus is hard to see on the white QR panel in dark mode:** the pale blue ring is about 1.7:1.
   It matters only where the panel has tabs, which today is the preview in the admin's QR settings: the
   donor pages leave the second and third channel out on purpose.
3. **English on the Malay site:** "Sample image — no QR code has been configured yet.", "Dedicated fund
   drive", and the heading and introduction of `/faq`.
4. **The sample QR image sits above "Scan using…"**, although the line below says that it is a sample.
5. **With text at 150% on a 375px phone, `/pets` scrolls sideways in Malay.** Measured before the filter row
   was allowed to wrap, so measure it again.
6. **At 1024px in Malay the species buttons cover the end of the search box** on `/pets`. The buttons are
   about 20px wider than their column. Seen in a screenshot on 2026-12-24.

**Settles when:** each point is fixed, or the owner declines it here. #354 is changing both pages.
