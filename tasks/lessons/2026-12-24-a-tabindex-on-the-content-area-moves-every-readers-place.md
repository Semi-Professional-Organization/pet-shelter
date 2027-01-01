# A `tabindex` on the content area moves every keyboard reader's place

**Learned:** 2026-12-24

The usual recipe for a skip link puts `tabindex="-1"` on `<main>` so that the jump can focus it. A
click on any plain text then focuses `<main>` too, because it is the nearest focusable ancestor, and
the next Tab starts from the top of the content. Measured in Chromium on `/faq`: click the last
paragraph, press Tab, and focus goes to the search box at the top. Without the attribute it goes to
the phone link beside the paragraph.

**Rule:** before you make a large container focusable, click text inside it and press Tab, with and
without the attribute. If a script must focus it, set the attribute then, and remove it on blur and on
pointerdown: a click inside an element that already has focus fires no blur.
