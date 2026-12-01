# The hero uses the approved transparent animal cut-outs

**Decided:** 2026-11-28

Supersedes `2026-11-28-hero-uses-existing-animal-photos.md` and
`2026-11-28-hero-uses-inline-art-until-a-shelter-owned-photo-is-available.md`. The owner clarified
that the requested hero assets are the existing transparent cut-outs and confirmed those files are
approved for use.

Use the eight existing cat/dog PNG cut-outs from `public/cutouts/` in the hero. Add exact `.gitignore`
exceptions for those eight only; leave unused cut-outs ignored. Keep them decorative (`alt=""` and
within an `aria-hidden` wrapper). Do not restore their continuous float animation until it has an
accessible pause control; the existing finding is recorded in
`tasks/open/wcag-findings-that-predate-the-blue-recolour.md`.
