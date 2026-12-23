# Fields are boxes, and labels and buttons are sentence case

**Decided:** 2026-12-23, by the owner, who agreed to change both rules in `docs/design-system.md`

- **Fields have a border on all four sides**, at 3:1 or better on every ground. They were underlines at
  1.26:1 on white, so on a white card they did not look like something to type in.
- **Labels, buttons and small headings are sentence case**, labels and buttons at 14px. They were small
  tracked capitals, slower to read and hard to tell apart.

The design review of 2026-12-23 raised both. The implementing session chose the border colours, the
0.69rem corner, and the focus outline of buttons in place of the changed bottom rule.

**Kept in capitals:** the sponsor certificate, a printed document, and the status line in emails
(`src/lib/email.ts`), which this change left alone. The files that pull request #354 is
changing keep theirs until it merges; `tests/unit/designSystemGuards.test.ts` lists them.
