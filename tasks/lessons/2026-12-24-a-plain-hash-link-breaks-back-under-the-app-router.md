# A plain hash link breaks Back under the App Router

**Learned:** 2026-12-24

The skip link was a plain `<a href="#main-content">`. The browser added a history entry without
Next's own state, and Next's router ignores such an entry. After skip, a link to another page and Back,
the address was `/faq#main-content` and the screen still showed the other page, in the production build
too. My own check of Back had passed: it printed the address and never read the page. The interface
reviewer asked for the page.

`next/link` fixes Back but leaves the keyboard position on the link, so the skip link moves focus
itself and does not touch the address.

**Rule:** under the App Router, do not let the browser follow a hash link on its own. When you check
Back or Forward, assert on what the page shows, not only on the address.
