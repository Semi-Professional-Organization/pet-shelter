# The gallery's age filter shows translation keys instead of age names

**Status:** open · opened 2026-12-23 · observed in a browser at `09af111e`

On `/pets`, the Age Group select lists "pets.puppyKitten (< 1 yr)", "pets.young (1 – 2 yrs)",
"pets.adult (3 – 7 yrs)" and "pets.senior (8+ yrs)". Seen in English; the code below says Malay reads
the same.

`AGE_BAND_LABEL_KEYS` in `src/components/features/pets/PetGallery.tsx` names keys under `pets.`, and
the dictionary has these four under `common.` in both languages. The call passes no fallback, so `t`
returns the key itself. It is not one of the seventeen in
`tasks/open/translation-keys-the-dictionary-does-not-have.md`: that list came from literal keys, and
these are looked up through a record.

**Settles when:** the four keys resolve in both languages, with a test that reads the select's options.
