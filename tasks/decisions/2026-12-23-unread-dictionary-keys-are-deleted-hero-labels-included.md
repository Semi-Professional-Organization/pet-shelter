# Unread dictionary keys are deleted, the two hero labels included

**Decided:** 2026-12-23, under the plan the owner approved for issue 122

Reverses one part of `2026-09-22-hero-drops-the-unopenable-quiz-and-sponsor-dialogs.md`. That entry kept
`hero.quizBtn` and `hero.sponsorBtn` unread, so that their Malay would not be lost if the hero buttons
came back. The dictionary now holds only keys that the code reads, and a test enforces it.

The words are kept here instead:

| Key | English | Malay |
|---|---|---|
| `hero.quizBtn` | Pet Compatibility Quiz | Kuiz Keserasian Haiwan |
| `hero.sponsorBtn` | Sponsor Care | Taja Kos Penjagaan |

**Why:** an unread key looks like the site's copy, and a translator who edits it changes nothing. An
exception kept for a feature that may return would need its own place in the test's list. The other 82
deleted keys are in the history of `src/lib/i18n/translations.ts`.
