# A decision email's plain-text half gives only the raw status

**Status:** ASSERTED · opened 2026-12-23 · raised by review round 3 of the #387 change, read in the code

`sendApplicationStatusUpdateEmail` (`src/lib/email.ts`) writes its letter in the HTML half only. The
plain-text half says "Status: REJECTED" with the tracking link and the shelter's address, so somebody
whose mail program shows plain text reads no thanks and no explanation. Since #387 more applicants
receive this email.

**Settles when:** the plain-text half carries the same wording as the HTML for each status, with a test.
