# Comments still describe a warning the status save no longer returns

**Status:** open · opened 2026-12-23 · raised by the review of PR #441, narrowed the same day

This entry was about a status save reading this server instance's copy of the application for its
audit entry. Everything the save reports now comes from the row its transaction read
(`tasks/decisions/2026-12-23-a-save-works-from-the-row-its-transaction-read.md`), and the smaller
points about `emailOwed`, the recipient and the optional `application` are settled with it. One is left:

- Comments in `src/hooks/useApplicationTableController.ts` and
  `src/components/admin/ApplicationDetailDialog.tsx` still describe a `warning` that
  `updateApplicationStatus` no longer returns, and `UpdateApplicationStatusResult` still declares it.
  They go when the board's banner does.

**Settles when:** the field, its comments and the banner that shows it are removed.
