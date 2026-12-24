# The English staff console declares Malay when Malay is the stored language

**Status:** open · opened 2026-12-24 · read at `668de893`

`LanguageProvider` sets `<html lang>` to the stored language on every page. The staff console is written
in English, so a member who chose Malay on the public site gets an English console marked `lang="ms"`,
and a screen reader may read it with Malay pronunciation (WCAG 2.2, 3.1.1 Language of Page). Seen in the
review of the skip link, which is the console's only Malay text there.

The same fault for single English passages on public pages is
`english-fallback-text-is-not-marked-english-on-malay-pages.md`.

**Settles when:** an English staff page carries `lang="en"` whatever language is stored, with the skip
link marked as Malay if it stays Malay there.
