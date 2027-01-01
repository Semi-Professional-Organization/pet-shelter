# Hairlines are sand and the footer is cream

**Decided:** 2026-12-24, on the plan that the owner approved on 2026-12-23 (#236)

When the accent became light blue on 2026-10-28, the neutrals stayed as they were in the old terracotta
palette. Each item on that list now has an answer:

| Item | Answer |
|---|---|
| Pink hairlines | Retinted. `--border` and `--sidebar-border` are sand `#e4dccb`, in dark `#374151` |
| Grey footer | Retinted. `--frame-footer` is cream `#fdf0cf`, one step deeper than `--work-ground`; in dark navy `#0d1422` |
| Rosewood body copy | Kept. It belongs with the brown headings and is 6:1 or better in the footer |
| Solid blue navbar | Kept. It was the owner's choice, and its links pass 4.5:1 in the browser |
| Peach trait chips | Kept. Known traits are blue icons now, so peach is left for a tag without an icon |
| Bulletin media borders | Already gone |

Chosen over cool grey neutrals, which would sit against a cream page. Chosen over pale blue chips, because
pale blue marks what is selected.

The tokens are site-wide, so cards, dialogs, tables and the admin sidebar change with the home page.
`EMAIL_BRAND.border` copies `--border` and a guard keeps them equal, so emails get the sand line too.
