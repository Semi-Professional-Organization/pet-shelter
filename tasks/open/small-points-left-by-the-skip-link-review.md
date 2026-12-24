# Small points left by the skip link review

**Status:** open · opened 2026-12-24 · read at `1e9169b4`

Three Low findings about test code from the last review pass of the skip link. The review rule stops
there, so they wait for the next change to these files.

- `tests/components/AppShell.test.tsx`, last test: the name says the admin path's own shell has a skip
  link, but it renders `/admin/login`, which has none. Use `/admin/pets`.
- `e2e/specs/08_skip_link.spec.ts`, `skipLink()`: the 30 second poll does not retry while the link is
  absent, so it gives up at the 15 second action timeout. Wait for the link to be attached first.
- The same helper reads React's private `__reactProps` key to know that the page is ready, and has no
  `ceiling:` comment. A React upgrade that renames the key fails every case with no hint.

**Settles when:** the three are fixed.
