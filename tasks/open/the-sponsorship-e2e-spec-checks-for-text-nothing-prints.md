# The sponsorship e2e spec checks for text that nothing prints

**Status:** ASSERTED · opened 2026-12-23 · found by the review for issue #132, read from the code

The last lines of `e2e/specs/02_rescue_sponsorship_receipt.spec.ts` expect no "official e-receipt"
badge and no "instantly on-screen" text. No code prints either any more, so both checks pass
whatever the page does. The comment above them says that the page's FAQ "still, correctly, says an
e-Receipt is emailed later". That stopped being true when the tax wording was removed (#239).

The `HFS-DON-` check above them still does its job. It was left because #354 is changing the spec.

**Settles when:** the comment is corrected, and the two checks are removed or replaced by one that
could fail.
