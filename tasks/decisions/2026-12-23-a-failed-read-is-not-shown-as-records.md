# A failed read is not shown as the shelter's records, or saved as a page

**Decided:** 2026-12-23 by the owner, who approved the plan for #203 and #271.

Narrows `2026-10-27-fixture-animals-are-display-only-during-an-outage.md`, which let any page show the
bundled demo animals for the length of an outage. Two kinds of page no longer may:

- **The staff pets and applications boards.** Since #408 a whole outage closes the admin area. What was
  left is a board whose own query fails while the sign-in check answers: a column a deployment is
  missing, a timeout, a lost connection. It showed ten demo animals and three demo applicants, or no
  applications for a real animal. It now shows the console's error screen and no records. Marking the
  records as demo data was the other choice; it leaves staff with controls over records that are not
  theirs.
- **A pet's own page, `/pets/[id]`.** Next.js saves it on the first visit and keeps it until that animal
  is edited or the site is deployed.

## What was observed

A production build with the database address unreachable, then `next start`:

- The build saved all ten demo profiles. An id the demo copy does not hold, as a real animal's would be,
  was saved as 404 on its first visit. Both were still served once something answered at that address,
  without a connection to it.
- On throwaway routes, a render that throws answers 500 and is not saved, and the next visit after
  recovery is saved. A timed renewal that throws keeps the earlier copy; a copy discarded by
  `revalidatePath` is gone, and the page answers 500 until the database does.
- With this change, the same build saved no profiles, `/pets/pet-001` and an unknown id answered 500
  uncached, and the next visit asked the database again.
- Next.js cannot mark one render of a saved route as not to be saved: `connection()` there gives a 500.

## So

The caller of a reader says what a failed read means: `onOutage: "refuse"` throws, and the default still
answers from memory. `/pets`, `/adopt` and the donation page's chooser keep the default, because they load
on every visit. With no `DATABASE_URL` nothing changes.

Rejected for the profile: rendering it on every visit, which makes each view wait for the database and
still says "not found" for a real animal in an outage; and renewing it every few minutes, which can
replace a good page with "not found".

`STRICT_PERSISTENCE` stays off in production. It would put an error page in place of `/`, `/pets` and
`/adopt` too, and fail every build that cannot reach the database.

**What it costs.** A profile nobody opened before an outage shows an error during it. So does one whose
saved copy was just discarded: editing an animal discards its page, and saving the settings discards
every page. A build that loses
the database after listing the animals fails, and the previous deployment stays up; one that cannot
reach it at all succeeds and saves no profiles.

Pinned by `tests/integration/anOutageIsNotShownAsRecords.test.ts`.
