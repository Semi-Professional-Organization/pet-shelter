# Small points left by the fields and labels review

**Status:** open · opened 2026-12-24 · from code-review pass 2 of pull request #490, read in the code
unless a line says otherwise. All were rated Low.

1. **A donation claim is squeezed while it is being dismissed.** `ReconciliationQueue.tsx`: at 1024px the
   claim's text has about 47px (measured by the reviewer; 62px before the change).
2. **The bank account row cannot wrap** in `BankTransferDetails.tsx`. It shows only once an account is set.
3. **Text still at 12px:** the checkbox label on the Reports tab (`TransparencyEditor.tsx`), the payment
   legend in `SponsorshipModal.tsx`, and a label, text area and button in `DonationQrSettings.tsx` (#354).
4. **Fields with their own look:** the native selects in the pet gallery and the pet admin screens (#354),
   the unused `SelectTrigger` (still an underline), and rounder corners in `SponsorAuthForm.tsx`,
   `CaretakerQaBox.tsx` and `DonationWidget.tsx`. `docs/design-system.md` says every field shares one class.
5. **Capitals and sizes:** the quiz result writes the species in capitals in code; the payment name in the
   compact `DonationQrPanel.tsx` is 10px, like its subtitle.
6. **Dead classes:** `h-9` on the custom amount and `h-8` in `SidebarInput` lose to the 40px minimum.
7. **The capitals guard does not notice** when a file on its list no longer needs to be there.
8. **`docs/page-style-guide.md`, section 8,** does not say that the hero button's letter spacing takes effect.

**Settles when:** each point is fixed, or the owner declines it here. Points in files that #354 is changing
wait for it.
