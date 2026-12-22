# The applications board returns to page one twice after a change

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

TanStack Table resets its page index whenever `data` is a new array. A change on the applications
board makes one for the optimistic overlay and another when the server's list arrives, so a reviewer
on page 2 is sent to page 1, and again if they have paged forward meanwhile. Before PR #334 the
board ignored the server's later lists, so it was sent back once. The stale rows that hid were the
defect (#169); the second jump is what remains.

`autoResetPageIndex: false` needs the page reset by hand when the filter or search changes, and
clamped when rows disappear.

**Settles when:** a change on page 2 leaves the reviewer on page 2, with a component test.
