# The language choice is a saved preference, not an address

**Decided:** 2026-12-23, by the owner (#123)

The owner approved keeping the language as it works today, in these words: "language choice should be
in user settings". The EN/BM switch saves the choice in the reader's browser. There are no `/ms`
addresses, and the server does not read the choice.

## What each reader gets

- **A reader with JavaScript** gets the saved language once the page has loaded, and `<html lang>`
  changes with it.
- **A crawler, or a reader without JavaScript,** gets English marked `lang="en"`. The label is true of
  the text it sits on. What is missing is a Malay page, not a correct label. Eleven pages of the live
  site, fetched on 2026-12-23 with the Malay cookie and `Accept-Language: ms`, all answered this way.

No page gives up its cached copy.

## Why not a cookie the server reads

Reading a cookie in the root layout made every route dynamic in a test build. Without it the build
has 13 static routes and 10 prerendered pet pages. It would also not help the readers this is about: a
crawler sends no cookie, and a reader without JavaScript cannot use the switch that sets one.

The switch still writes a one-year `hope_for_strays_lang` cookie (`setLanguage` in
`LanguageProvider.tsx`) and nothing reads it: the saved choice comes from local storage. This decision
gives the cookie no use, so removing the write is a safe later tidy-up.

## Why not `/ms` addresses

They are the only option that gives a search engine Malay text. English addresses could stay as they
are. It touches 19 public pages, their links and every `revalidatePath` call, and cannot easily be
undone once the addresses are indexed. It is worth its own plan if Malay search traffic becomes a goal.

## Not decided here

Saving the choice on an account, so it follows a person between devices. Visitors have no account.
Sponsors and staff do, but there is no settings page for a language and no column to store it.
