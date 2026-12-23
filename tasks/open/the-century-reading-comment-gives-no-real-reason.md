# The comment on the age parser's century reading gives no real reason for it

**Status:** open · opened 2026-12-23 · Low, from the review of pull request 486

`isoDate` in `src/lib/domain/petAge.ts` reads a year of 0 to 99 as 1900 to 1999, while `isIsoDate`
in `src/lib/domain/transparency.ts` reads it literally. Its comment says the literal reading was
withdrawn because it turned an intake of `26-06-12` from 1926 into 26 AD, "which the pet form
refuses as more than 60 years ago". The form refuses 1926 by the same rule, so that does not say
why the difference is kept. The real reason is only that the change fixed junk ages and nothing a
person would notice.

**Settles when:** the comment says that, or `isoDate` reads years literally and the pinned tests in
`tests/unit/petAge.test.ts` are changed with it.
