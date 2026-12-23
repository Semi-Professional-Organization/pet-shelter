# The API check still misreads five rare route shapes

**Status:** open · opened 2026-12-24 · left by the last review of the change that made the check read
the syntax tree (all Low)

No route in the app has any of these shapes, and a false error can be exempted. All five are in
`docs/reference/api-standard/conformance.ts`, and each was seen by running a planted route.

Conforming routes that the check reports:

1. **C6, a name inside a type.** `typeof repo.list` in a handler counts as a use of a top-level helper
   named `list`, because `isReference` accepts the right side of a qualified name.
2. **C6, zod's `decode` and `safeDecode`.** They check a value like `safeParse`, but
   `SCHEMA_PARSERS` does not list them.
3. **C6, an imported `parse` passed on by name**, as in `.map(parse)`. A bare name counts only when it
   is called.
4. **C9, `export default async function POST()`.** A default export counts as a handler of that name.

A route that breaks the rule and is not reported:

5. **C6, `export const { PUT, OPTIONS } = handlers`** where one object in the file holds both. The two
   are judged as one, so a schema parse in one method clears the other.

**Settles when:** each shape has a case in `docs/reference/api-standard/tests/conformance.test.ts`, or
the `ceiling:` comment at the top of the checker names it. Read
`tasks/decisions/2026-12-24-the-api-check-is-quiet-when-it-cannot-tell.md` first.
