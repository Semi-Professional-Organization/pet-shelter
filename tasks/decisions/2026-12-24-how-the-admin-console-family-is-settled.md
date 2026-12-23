# How the admin console and staff accounts issues are settled

**Decided:** 2026-12-24

The owner answered six questions about the issues under #189 and agreed with each recommendation.

1. **When an admin board's own query fails, it shows the section's error page**, not the demo records. This narrows
   `2026-10-27-fixture-animals-are-display-only-during-an-outage.md`, which left display as it was, for the admin
   boards only. The change comes with the pull request for #168; until then the boards behave as before.
2. **The receipts export asks for `VIEW_AUDIT_LOG`.** Its button is on that page, whose own export already holds the
   donation entries. `RECONCILE_SPONSORSHIPS` was the alternative; the same roles hold both today.
3. **Reactivating somebody who never accepted their invitation makes them INVITED again, with a new link.** Refusing
   would leave no way in, because Invite also refuses the address.
4. **An account with the retired VOLUNTEER role is changed one at a time, by a person.** One SQL statement for all of
   them would let each read applicants' personal details without anybody having chosen that.
5. **Four pull requests, in order:** silent screens, notices and dialogs, roles and reactivation, console leftovers.
6. **A dead invitation link is reported after the password is typed (#171, section 4), and that stays.** Checking the
   link on opening needs a new public endpoint that tests tokens, to save one person typing a password.
