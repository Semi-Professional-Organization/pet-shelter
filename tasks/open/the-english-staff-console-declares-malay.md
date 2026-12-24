# The English staff console declares Malay when Malay is the stored language

**Status:** open · opened 2026-12-24 · read at `668de893`

`LanguageProvider` sets `<html lang>` to the stored language on every page. The staff console is written
in English, so a member who chose Malay on the public site gets an English console marked `lang="ms"`,
and a screen reader may read it with Malay pronunciation (WCAG 2.2, 3.1.1 Language of Page). A few parts
of the console do follow the stored language: the status labels in `PetDataTable.tsx`, the Close buttons
of the shared dialog and sheet, and the skip link. Seen in the review of the skip link.

The same fault for single English passages on public pages is
`english-fallback-text-is-not-marked-english-on-malay-pages.md`.

**Settles when:** an English staff page carries `lang="en"` whatever language is stored, and every part
that is still shown in Malay there is marked as Malay.
