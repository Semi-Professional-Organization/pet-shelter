# English shown in place of missing Malay is not marked as English

**Status:** open · opened 2026-12-23 · read at `45860b0f`

On the Malay site the page declares `lang="ms"`. A notice or an FAQ answer with no Malay text shows
its English there, with nothing marking it as English, so a screen reader reads it with Malay
pronunciation (WCAG 2.2, 3.1.2 Language of Parts).

`toBulletin` and `toFaqItem` fill the missing Malay with the English on the server, so the component
that draws the text cannot tell a translation from a fallback. A fix has to carry that difference to
the browser, for instance by leaving the Malay field empty and choosing the English there.

**Settles when:** English shown in place of missing Malay carries `lang="en"`, on the bulletins and
the FAQ.
