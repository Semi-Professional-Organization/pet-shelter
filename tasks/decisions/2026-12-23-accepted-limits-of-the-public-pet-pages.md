# Some limits of the public pet pages are accepted as they are

**Decided:** 2026-12-23, by the owner, with the plan for the second round of the public pet pages
(#186). Each was recorded by a review as Low, beside faults that two pull requests fix: #476 for the
card, and #484 for the gallery.

**Tags** (from #426)

- A comma splits a qualified tag: "House trained, not yet reliable" counts as house trained, on the
  profile, in the quiz and now on the gallery card. It follows from
  `2026-12-23-combined-pet-tags-are-read-part-by-part.md`.
- The card departs from that decision in two ways, because it draws icons. It splits a tag with no
  training in it when every part has an icon ("Playful, sponsor-needed"), where the profile and quick
  view show it as typed. And it keeps what is left beside a training whole unless all of it is known,
  so "No cats, dogs or kids, house trained" does not become a chip "dogs or kids".
- A search of several words matches across a tag's word boundaries, so "is a" finds "Disabled". It
  can only widen a search.

**Fee and photo** (from #424)

- A multiplier is ignored: "RM 1.5k" reads as 1.5 and "RM 2k" as 2. Only the structured data uses
  the number; people see the text staff typed.
- Only the English word counts as free. "Percuma" gives no offer, which is safe. What a fee means is
  #124's question, not this one's.
- A profile with no offer is not shown as a product result by Google, which asks a Product for an
  offer, a review or a rating. That is better than advertising an invented price. Read in Google's
  documentation; its test tool was not run.
- The quick view and the card each remember one failed photo. The cost is one more failed request.

**The gallery** (from #430)

- An open gallery does not fetch its animals again when a filter changes, so a tab left open can show
  an animal as Available after it was adopted. The application itself is checked against the
  database. **Rejected:** polling, and a server render per filter change, which PR #411
  removed.
- The test double of `useSearchParams` subscribes in an effect, so a URL written between a render and
  its effect is not delivered. No test needs it.
- Two tutorials under `docs/` still show a filtered `getPublicPets`. They teach an early design, and
  their other paths are gone too.
- The home page's build guard against reading the URL works only while nothing above the page
  suspends. Adding `src/app/loading.tsx`, or a Suspense boundary in the layout, would remove it.

**Reopen when** a visitor or a member of staff is misled by one of these, not because a review finds
it again.
