# The Malay training labels have not been checked by a native speaker

**Status:** ASSERTED · opened 2026-10-30

The Training row's Malay labels were written without a native speaker: "Latihan" (Training),
"Terlatih Tandas" (House Trained), "Terlatih Guna Kotak Pasir" (Litter Box Trained) and
"Terlatih Berjalan Bertali" (Leash Trained), in `src/lib/i18n/translations.ts`. An earlier
draft, "Terlatih di Rumah", read as "trained at home", so the wording is not a safe guess.

The age units "tahun" (years) and "bulan" (months), as in "2 tahun" and "5 bulan", are shown on the
public pages since 2026-12-23 and are unchecked too. They are in `formatAgeString`,
`src/lib/domain/petAge.ts`.

The profile's Support tab has one more unchecked sentence since 2026-12-23, for an animal open to foster
only: "{name} masih membina keyakinan dengan manusia dan memerlukan rumah asuhan dahulu." It is in
`src/components/features/pets/PetDetailView.tsx`.

**Settles when:** a Malay speaker confirms or corrects the four labels, the two units and that sentence.
