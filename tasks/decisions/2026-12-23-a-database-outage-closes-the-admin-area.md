# A database outage closes the admin area, and signs nobody out

**Decided:** 2026-12-23 by the owner: "yes to all three" to the Better Auth plan, whose first decision
is this one, then "yes to both" when asked what a signed-in member should see.

Reverses the outage half of `2026-09-08-a-deleted-member-loses-the-session-not-just-the-row.md`, which
let a member keep working on their cookie's own claims while the database was unreachable. With
sessions kept in that database there are no claims to fall back on.

What happens now:

- `getVerifiedSession` throws `SessionCheckUnavailableError`. Every guard passes it on, so every action
  is refused, with a message that says why.
- It never answers "nobody" for an outage. The console signs a member out on that answer, and the
  sign-in form they would land on cannot work either. A thrown call keeps the console on screen.
- A section shows `src/app/admin/error.tsx` inside the console.
- The console draws its name and tabs from the copy this browser keeps. A browser without one is told the
  sign-in could not be checked, and is not sent to the sign-in form.
- The sign-in form says sign-in is unavailable, not that the password is wrong, and no failed attempt is
  recorded.

**The in-memory accounts no longer vouch for anybody when there is a database.** The 2026-09-08 entry
kept them for a database that is reachable but was never seeded. Better Auth cannot start a session for
a member without a `users` row, so that case is gone: run `npm run db:seed:local`. With no
`DATABASE_URL` at all, outside production, the five demo accounts still sign in.
