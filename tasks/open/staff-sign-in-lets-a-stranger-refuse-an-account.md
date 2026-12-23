# Five wrong passwords a minute refuse the owner of a staff account

**Status:** open · opened 2026-12-23 · read from the code

Staff sign-in allows 5 attempts a minute for one email (`login:<email>` in `loginAction`,
`src/actions/auth.ts`), whoever makes them. Anyone who knows a staff address can send five wrong
passwords a minute and have its owner told "Too many login attempts". One network address is allowed
20 attempts a minute, so its own limit does not stop it.

The count is kept in each server instance's memory, so the owner is refused only on the instances
that saw the attempts. An owner who is already signed in stays signed in.

Sponsor sign-in (`sponsor-login:<email>`) and accepting a staff invitation (`accept-invite:<email>`)
have the same shape.

This is the usual trade-off of a per-account limit: it is also what slows somebody guessing one
account's password from many network addresses. The email limit on access requests was removed for
this reason, but there it protected no password.

**Settles when:** a decision entry accepts the trade-off, or sign-in slows guesses against one
account without refusing its owner.
