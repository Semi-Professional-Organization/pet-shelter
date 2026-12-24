# Some texts still speak of adoption for a foster-only pet

**Status:** open · opened 2026-12-23 · found while settling the pet status guards, and by the review of PR #492; read from the code

An Available animal tagged "Needs Socialising" is open to foster only, and the server refuses an
adoption application for it. These texts do not know that:

1. "WhatsApp Us" on the profile opens a message that says "I am interested in inquiring about adopting",
   beside "Apply to Foster". The share title says "Adopt" too (`src/hooks/usePetDetailViewController.ts`).
2. The page title and both link preview titles say "Adopt {name}", and the data for search engines gives
   the adoption fee as an offer in stock (`src/app/pets/[id]/page.tsx`).
3. `/adopt?petId=` is headed "Adopt {name}", and its notice says the animal is not accepting adoption
   applications without saying that it needs a foster home (`AdoptPageView.tsx`, `AdoptionWizard.tsx`).
4. The match quiz hides its adopt button but offers no foster link, and can still give "ready for
   immediate adoption" as a reason (`PetMatchQuiz.tsx`, `src/lib/domain/matchEngine.ts`).

None of them lets anyone submit an application.

One case offers more than words. The profile and the match quiz read a browser copy of the animals, seeded
from the bundled `pets.json`. For a live animal whose id matches a bundled one, a tag set by staff does not
reach them, so both still show "Apply to Adopt", the form opened from the quiz selects the animal, and the
server refuses at the end. On 2026-12-24
the owner deferred this to PR #498 (for #307), which removes that copy. Check it again when that work is on main.

Two comments are behind the rule as well:

5. `findPetForWriteAsync` in `src/lib/server/petRepository.ts` says its callers read the id, name, breed,
   status and archive flag. `submitApplication` also needs the tags: without them a foster-only animal
   counts as open to adoption.
6. `tests/unit/adoption/resolveDefaultPet.test.ts` says the status alone decides what the form offers.
   `tests/components/fosterOnlyIsNotOfferedForAdoption.test.tsx` holds the part it leaves out.

**Settles when:** the browser copy is gone, the two comments are corrected, and the texts follow `getPlacementOptions` or the owner
accepts them.
