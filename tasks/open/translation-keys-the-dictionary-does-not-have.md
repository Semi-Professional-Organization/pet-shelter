# The Malay for seventeen keys added on 2026-12-23 is unreviewed

**Status:** open · opened 2026-10-14 · rewritten 2026-12-23

`useLanguage().t` used to take any string and fall back to the caller's English when a key was in
neither dictionary, so seventeen labels, most of them in the adoption application, showed English on
the Malay site. The keys were added on 2026-12-23, and `t` now takes `TranslationKey`, so a missing
key is a compile error (`tests/unit/translationKeyTyping.test.ts`).

## Waits on a Malay speaker

An agent drafted the Malay and no speaker has read it. The first five carry legal weight.

| Key | English | Draft Malay |
|---|---|---|
| `adoptionForm.identificationLabel` | NRIC or Passport Number * | Nombor Kad Pengenalan atau Pasport * |
| `adoptionForm.identificationHint` | Used only to verify your identity at handover. Never shown on the public tracking page. | Digunakan hanya untuk mengesahkan identiti anda semasa serahan. Tidak sekali-kali dipaparkan di halaman semakan awam. |
| `adoptionForm.landlordApprovalLabel` | Landlord Approval * | Kelulusan Tuan Rumah * |
| `adoptionForm.landlordApprovalHint` | Tenancy agreements in Malaysia often restrict pets. We ask so nobody has to return an animal later. | Perjanjian sewa di Malaysia sering mengehadkan haiwan peliharaan. Kami bertanya supaya tiada sesiapa perlu memulangkan haiwan kemudian. |
| `adoptionForm.homeVisitAgreement` | I consent to a pre-adoption home check and a follow-up visit by a shelter volunteer. | Saya bersetuju dengan pemeriksaan rumah sebelum adopsi dan lawatan susulan oleh sukarelawan pusat perlindungan. |
| `adoptionForm.vetClinicLabel` | Preferred Veterinary Clinic * | Klinik Veterinar Pilihan * |
| `adoptionForm.vetClinicPlaceholder` | e.g. Klinik Haiwan SS2, Petaling Jaya | cth. Klinik Haiwan SS2, Petaling Jaya |
| `adoptionForm.dailyAloneHoursLabel` | Hours Alone on a Normal Weekday * | Tempoh Bersendirian pada Hari Bekerja Biasa * |
| `adoptionForm.referenceCodeLabel` | Your reference code | Kod rujukan anda |
| `adoptionForm.referenceCodeHint` | Save this code. You will need it, together with your email address, to track your application. | Simpan kod ini. Anda memerlukannya, bersama alamat e-mel anda, untuk menyemak permohonan anda. |
| `adoptionForm.nextStep3Prefix` (before a link) | Track live status anytime at | Semak status terkini pada bila-bila masa di |
| `adoptionForm.nextStep3Suffix` (after it) | using your reference code and email. | menggunakan kod rujukan dan e-mel anda. |
| `adoptionForm.trackNow` | Track my application | Semak permohonan saya |
| `common.next` | Next | Seterusnya |
| `common.copy` | Copy | Salin |
| `common.copied` | Copied | Disalin |
| `nav.sponsorPortal` | Sponsor Portal | Portal Penaja |

## Left in the code

- `useTypedTranslation` in `LanguageProvider.tsx` checked keys while `t` did not. It is redundant now.
  It stays until #354 merges, because removing it edits the navbar, footer and home sections that
  pull request changes.
- Many calls still pass an English fallback to `t`. The key always resolves, so the text is dead and
  can drift from the dictionary unseen.

**Settles when:** a Malay speaker has confirmed or corrected the seventeen strings, and
`useTypedTranslation` is gone.
