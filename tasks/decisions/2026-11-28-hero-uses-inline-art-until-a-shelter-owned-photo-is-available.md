# The hero uses original inline art until a shelter-owned photo is available

**Decided:** 2026-11-28

The hero is text-only because its previous PNG cut-outs are excluded by `.gitignore` and the
shelter does not have rights to them (`tasks/decisions/2026-10-20-merged-site-map-and-impact-page.md`).
Do not restore those files or replace them with another unverified photo source.

Use an original decorative SVG inline in `Hero.tsx` for now. It ships with the component, requires
no network request or separately deployed file, and is hidden from assistive technology because it
does not add information beyond the page copy. A shelter-owned, approved photo can replace it later
when the image editor/source is ready.
