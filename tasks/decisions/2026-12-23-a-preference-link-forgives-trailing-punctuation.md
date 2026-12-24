# A preference link forgives trailing punctuation

**Decided:** 2026-12-23 (#293; the choice is the owner's, made in the brief, #341)

The "manage your notifications" link ends in its token. A chat app or mail client that takes the
punctuation after a link as part of it puts that character on the signature, and #286 made the
signature check exact, so the link was refused. `getNotificationPreferencesAction` and
`updateNotificationPreferencesAction` now drop trailing whitespace and `) > , . ; ] ' "` from the
token before they verify it.

**What it costs.** For this one token type, several strings open the same page again, which is what
#286 removed. It is an acceptable trade here: these tokens have no revocation list to get around, a
token never ends in one of those characters, and the signature under them must still match exactly.
Whoever holds the longer string already holds the token.

**Where it stops.** `verifySignature` and `verifyNotificationToken` stay exact, so staff and sponsor
sessions are not affected. The one-click unsubscribe route is unchanged, because `&list=...` follows
its token.

Any other character, a curly quote or `!` for example, is still refused: the list is the brief's.

**Not chosen:** moving the token away from the end of the link. It would not help the links already
sent, which live for a year.

**Reverse it if** these tokens ever get a revocation list keyed on the token string.
