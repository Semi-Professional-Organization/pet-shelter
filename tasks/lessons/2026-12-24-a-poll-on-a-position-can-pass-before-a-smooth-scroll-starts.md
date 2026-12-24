# A poll on a position can pass before a smooth scroll starts

**Learned:** 2026-12-24

The skip link spec checked that the content does not end up under the sticky header, with
`expect.poll` on the distance between them. The site scrolls smoothly, so the first sample read the
page before it had moved, and that sample was already good. The link now jumps with
`behavior: "instant"` and the spec uses a plain `expect`: removing the scroll margin gives -64 and -56
pixels and the spec fails. If the link ever scrolls smoothly again, that check is hollow again.

**Rule:** a poll fits a value that starts wrong and becomes right. For a value that starts right and
may become wrong, make the movement instant, then check once. Break the code to see it fail.
