# An invitation nobody uses keeps its row

**Status:** open · opened 2026-12-24 · from #346

A staff invitation can be used for 72 hours. After that the account stays `INVITED`, with the person's
name and email, until somebody acts on it. This is true of a direct invitation and of an approved access
request alike. The daily job that deletes old access requests leaves these rows alone, because a Super
Admin chose the person and may still press Resend.

Until then, a person who missed the link and asks for access again is told that an administrator will
review it, and no administrator hears of it.

**Settles when:** the owner decides how long an unused invitation is kept, and a job removes it after
that, or a decision entry says that a Super Admin clears them by hand and the Members page offers a way
to do it.
