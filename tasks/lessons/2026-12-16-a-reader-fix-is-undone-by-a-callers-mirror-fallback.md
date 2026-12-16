# A reader's fix is undone by a caller's own fallback to the mirror

**Learned:** 2026-12-16

#206: `findServerApplicationByIdAsync` fell through to the `applications.json` mirror when the
database answered with no row, so a healthy database served demo applications. The fix made an
empty read return `null` inside the reader. But three admin actions in
`src/actions/applications.ts` (`updateApplicationStatus`, `scheduleApplicationInterview`,
`recordApplicationHomeVisit`) each read
`(await findServerApplicationByIdAsync(id)) || findServerApplicationById(id)`: their own fallback to
the mirror, written when the reader could not be trusted to reach it. With the reader fixed, that
`||` put the fixture back for exactly the case the fix closed. A test of the reader alone cannot
see that; an adversarial review of the batch's brief caught it before it shipped.

**Rule:** when you change what a reader returns on an empty read or a failure, grep its callers
for `||`, `??` and `catch` around the call, and for a direct call to the fallback it used to make
itself (here `findServerApplicationById`). A caller that compensated for the old behaviour now
re-creates it; remove the compensation in the same change, and test through the caller, not only
the reader.
