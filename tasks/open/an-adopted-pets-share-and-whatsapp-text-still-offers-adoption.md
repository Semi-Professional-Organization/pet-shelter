# An adopted pet's Share and WhatsApp text still offers adoption

**Status:** open · opened 2026-12-31 · found while fixing the adopted pet's Support tab (#541); read in the code

On an Adopted animal's page, "Share Pet" sends "Adopt {name}" and "looking for a forever home", and
"WhatsApp Us" opens a message asking about adopting the animal. Both texts are built in
`src/hooks/usePetDetailViewController.ts`. The message separates only animals in rehabilitation from
all others, and the share text is the same for every animal.

The page's title and its link previews say "Adopt {name}" for every status too, from `generateMetadata`
in `src/app/pets/[id]/page.tsx`.

**Settles when:** none of these texts offers an Adopted animal for adoption, with a test for each.
