# The public access-request form has known limits

**Status:** open · opened 2026-12-16 · from #322

#322 replaced the shared staff invite code with a public "Request Access" form whose requests a
Super Admin approves. It shipped with the five limits below. The first three are deliberate and
marked `ceiling:` in the code; #322's review found the last two.

1. **A flood can fill the approval list.** At most 25 live requests are held at once
   (`MAX_OUTSTANDING_ACCESS_REQUESTS` in `src/lib/domain/member.ts`). The per-address and
   per-email rate limits slow one source, but someone using many addresses can fill the list,
   and real requests are then turned away until a Super Admin rejects the junk or it lapses.
2. **Some requests are never announced by email.** Super Admins get at most one "requests are
   waiting" email per 10 minutes. A request that arrives while that window is closed is not
   announced on its own, and if the mail provider fails, nothing is sent until the next window.
   The Members page always shows the true count (`alertSuperAdmins` in `src/actions/auth.ts`).
3. **Timing could in principle tell a new address from a known one.** Every reply is worded the
   same, and the expensive step runs on every path, but a new address costs an INSERT where a
   known one costs an UPDATE that matches nothing (`requestAccessAction`).
4. **The 25-request cap can reveal, slowly, whether an address already had a row.** A request
   from a new address (or one whose request lapsed) adds a live request. A request from an
   address that already has a row (a member, an invitee, a suspended account, a live or rejected
   request) adds nothing. The replies are worded the same, but when the list is one short of
   full, the reply to the *next* request shows whether the count moved. Only an address with no
   row uses up the free slot, so the rate is bounded by how fast slots free up: a request
   lapsing after 7 days, or a Super Admin rejecting one. It also keeps the list visibly full and
   leaves a request in the name of every new address tried. Left in place by #322, not yet
   decided by the owner, because sign-in timing on the same page reveals the same thing far
   faster, one attempt per address:
   `tasks/open/sign-in-timing-reveals-which-addresses-have-accounts.md`. Closing this one alone
   would hide nothing.
5. **Anyone can file a request in someone else's name, first.** A request proves nothing about
   its address, so anyone can file one for a colleague's address with a junk name and note.
   While that request is live, or once it is rejected, later requests from the address change
   nothing and alert nobody, yet get the same "A shelter administrator will review your
   request" reply, so the real person is never told. An approved request whose invitation
   expired unused behaves the same way. The Reject dialog warns the administrator that asking
   again will not reopen a rejected request, and the administrator can still invite the address
   directly.
6. **The invitation an approval sends greets the person by the name they typed.** Before #322
   every name in an invitation came from an administrator. Now an approved request's name, up to
   100 characters from the public form, opens the shelter's email ("Hello <name>,") to whatever
   address was typed. It is sent as escaped text, never HTML, and the approver sees the same name
   in the Approve dialog, but an approver who skims could send the shelter's domain out with a
   stranger's words in it. The alert email to Super Admins carries no requester text for this
   reason.

**Settles when:** each limit is either removed or accepted in a decision entry. Removing them
means: a CAPTCHA or similar for 1; a trailing alert for 2; a constant-time reply for 3; for 4, a
cap that every accepted request spends whatever it changed, in place of the count of live rows;
for 5, an alert to Super Admins, telling the requester nothing, when an address with a live,
rejected or expired request asks again; for 6, a name the approver confirms or edits in the
Approve dialog, or an invitation that leaves the typed name out.
