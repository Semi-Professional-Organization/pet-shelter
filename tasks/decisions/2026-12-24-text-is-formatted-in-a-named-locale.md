# Text is formatted in a named locale, not in the machine's

**Decided:** 2026-12-24 · the owner's choice of 2026-12-23, for #148

Four calls in `src/` left the format of a number or date to the machine: the wishlist price, the audit
log's time and date, and the length limit in the bulletin form's error. They now use `en-MY`, as most
other display calls do. Text in Malay uses `ms-MY`, and the figures in `src/lib/domain/metrics.ts` use
`en-US`; both stay. `tests/unit/localeFormatting.test.ts` refuses a new `toLocaleString`,
`toLocaleDateString` or `toLocaleTimeString` without a locale.

- **Not taken: pinning the locale of the test harness.** It would make the tests agree with each other and
  leave the fault in the browser, where a German one showed RM 2,400 as `RM 2.400`.
- **No `ms-MY` for the Malay site here.** The one public call is a number, and both locales write it the
  same way.
- **The time zone is not touched.** The audit log still shows the time zone of the browser.
