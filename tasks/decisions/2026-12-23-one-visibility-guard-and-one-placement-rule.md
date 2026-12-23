# One guard says who is visible, one rule says what they are open to

**Decided:** 2026-12-23. The owner approved the plan and its four recommendations.

**Foster only means foster only.** An Available animal tagged "Needs Socialising" is not open to
adoption. The server refuses it whatever a screen shows. The screens follow the same rule over the copy
of the animal they hold, and the profile and the match quiz still hold a browser copy that can lack the
tag (`tasks/open/the-browser-pet-store-skips-a-database-only-pet.md`). This settles the first "not decided" point of
`2026-10-03-foster-means-socialising-not-rehab.md`, which had marked the rule interim. A visitor who
applies anyway is told the animal needs a foster home first and to ask on WhatsApp. The rule stays in
`getPlacementOptions`; `isAdoptable` on the status presentation is only its status half and must not
decide an adoption by itself. That reverses the section "Adoptable means
`getPetStatusPresentation(status).isAdoptable`" of
`2026-09-22-a-public-adoption-submission-validates-its-target-against-the-database.md`.

**Applications already stored are left alone.** Staff decide them by hand, and approving one does not
check the tag.

**Visibility is a separate question, with one copy.** `findVisiblePetById` in
`src/lib/server/visiblePet.ts` checks that the animal exists, has exactly the requested id and is not
archived. It does not read the status, because the profile shows animals of every status. It returns
the reason for a refusal, because the page, the adoption form and sponsorship checkout answer in
different words on purpose. A flag picks the reader: the page needs the animal's history and the two
forms do not. An outage is refused either way (`2026-12-23-a-failed-read-is-not-shown-as-records.md`).

**Why not in `petRepository.ts`.** Two suites replace that whole module with a double holding only
`findPetForWriteAsync`. A new export there would have forced edits to the guard tests that were meant
to prove nothing changed.

**An adopted animal will not be open to sponsorship; pending and foster-only ones stay open.** Decided
here, not built here: `tasks/open/an-adopted-animal-can-still-be-sponsored.md`.

Pinned by `tests/integration/adoptionSubmissionGuards.test.ts` and
`tests/components/fosterOnlyIsNotOfferedForAdoption.test.tsx`.
