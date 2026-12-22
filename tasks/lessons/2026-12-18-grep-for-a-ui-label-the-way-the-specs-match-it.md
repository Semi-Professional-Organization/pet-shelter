# Search for a UI label the way the specs match it: case-insensitively, by its words

**Learned:** 2026-12-18

The hand-off for relabelling the review dialog's "Coordinator Review Remarks" box said "e2e specs
do not reference the remarks box label (grep e2e/ for Remarks/app-notes: none)". One does:
`e2e/specs/04_admin_application_review.spec.ts` asserts `dialog.getByText(/coordinator review
remarks/i)`. A case-sensitive grep for `Remarks` cannot find a lower-case regex, and the
Playwright tier does not run locally while Docker Desktop is off, so the relabel would have
failed only in CI, after the push.

**Rule:** before renaming or relabelling anything a user sees, run `grep -rni "<the label's
words>" e2e tests src` with `-i`, and search for a distinctive lower-case phrase from the label,
not one capitalised word. Specs here select by role name or text regex with the `i` flag, so the
spelling in the component is not the spelling in the spec.
