# "My name" can be signed "Shelter Team" without telling the editor

**Status:** open · opened 2026-12-23 · read at `45860b0f`

In `/admin/bulletins`, "My name" signs a new notice with the editor's display name. If that name is
blank or contains an "@", `bylineForNewNotice` signs "Shelter Team" instead, so that an email address
is never published. The save reports success and does not mention the change, and the help text under
the choice still says it publishes your own name. An edit does not offer "My name", and no screen
renames an active member, so the editor cannot put it right in the app.

It needs a display name that is an email address, which the invite and access-request forms accept.
Refusing one there would remove most of the problem.

**Settles when:** the form shows the name that will be published, or says why it cannot be used.
