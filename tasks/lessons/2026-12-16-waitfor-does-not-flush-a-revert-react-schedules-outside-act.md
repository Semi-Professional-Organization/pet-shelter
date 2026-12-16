# RTL's waitFor does not flush an update React schedules outside act

**Learned:** 2026-12-16

The applications board moved to `useOptimistic` over the server's list (#169, sections 1 and 2).
A refused decision shows the new status while its request is in flight and falls back when the
transition ends. In `tests/components/ApplicationReviewControls.test.tsx`, "keeps the dialog open
with the server's refusal when a decision is refused", `await waitFor(() =>
expect(rowStatus()).toHaveValue("SUBMITTED"))` never saw the row fall back, though the component
was right. React schedules that revert outside the click's `act` scope, and polling with `waitFor`
does not flush React's act queue, so the update sat there until something did. Wrapping a single
macrotask in `act` let it run:

```ts
await act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
expect(rowStatus()).toHaveValue("SUBMITTED");
```

A browser has no such queue; the failure was the test's alone, and taking it for the component's
would have sent the fix to the wrong file.

**Rule:** when a `waitFor` on a `useOptimistic` revert, or on anything else React applies when a
transition ends, times out while the code looks right, flush with `await act(async () => { await
new Promise((r) => setTimeout(r, 0)); })` and assert directly. Comment why at the call, since a
bare `act` with an empty timer reads like noise and the next editor will delete it.
