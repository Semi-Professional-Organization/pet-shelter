# The QR settings offer uploads that no donor sees

**Status:** ASSERTED · opened 2026-12-23 · found by the review for issue #132, read from the code

The "Donation & QR Codes" tab of `/admin/settings` takes three images: DuitNow, Touch 'n Go and
bank transfer (`src/components/admin/DonationQrSettings.tsx`). Its text says that donors pay through
all three, and its preview (`QrPreviewDialog.tsx`) shows all three.

Donors see only the DuitNow one. `DonationWidget.tsx` and `SponsorshipModal.tsx` pass empty strings
for the other two on purpose, because a pledge has no payment method that could record them. So a
coordinator can upload a code, see it in the preview, and never learn that donors do not get it.

It was left because #354 is changing both admin files.

**Settles when:** the tab offers only what a donor sees, or says that the other two are not shown;
or each gets a payment method on the pledge, the receipt and the staff queue.
