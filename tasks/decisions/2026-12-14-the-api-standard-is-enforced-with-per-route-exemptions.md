# The API standard is enforced with per-route exemptions

**Decided:** 2026-12-14

CI runs the conformance linter of `docs/reference/api-standard`. A rule that does not fit a
route is exempted by route and rule, with a reason, in
`docs/architecture/api-conformance-exemptions.json`, rather than by editing the route to satisfy
it or by switching the rule off everywhere. The file sits outside the kit so the kit stays
portable.

- The one-click unsubscribe route is also exempt from C6 (query parameters need a schema parse),
  which issue #229 did not ask for: a strict parse would turn away an unsubscribe link that
  gained a tracking parameter on its way through mail tools.
- `upload` answers errors as `application/problem+json` with `type: "about:blank"`. The problem
  helper is local to that route; the kit's `problem.ts` is reference code that the app does not
  import. Move it to `src/lib` when a second route needs it.
