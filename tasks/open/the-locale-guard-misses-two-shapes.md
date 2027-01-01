# The locale guard misses two shapes, and no test looks at the audit log's date

**Status:** open · opened 2026-12-24 · from the review of the pull request for #148, rated Low

`tests/unit/localeFormatting.test.ts` refuses a formatting call without a locale. Two shapes pass:

1. An `undefined` inside a conditional, as in `toLocaleDateString(isMs ? "ms-MY" : undefined)`.
2. A file whose only such call is optional, as in `toLocaleString?.()`: the text filter that picks the
   files wants the bracket straight after the name.

`src/` has neither today. The comment at the top of the file also says that no test of the output can
catch the fault. That holds for numbers only: a date does differ, and
`tests/components/AuditLogViewer.test.tsx` could assert `23/12/2026`.

**Settles when:** the guard refuses both shapes and a test asserts the audit log's date, in the next
change to either file.
