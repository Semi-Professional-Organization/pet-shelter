# The match quiz reads the status and a tag for special needs, not the medical note

**Decided:** 2026-12-23

The quiz counted any medical note as special needs. Staff also write routine notes there ("Healthy.
Vaccinations and heartworm prevention up to date."), and all 10 seed pets carry one, so every animal
scored 12 of 25 for a first-time owner and showed "Requires special medical or dietary attention"
(#246).

The owner chose, on 2026-12-23: the quiz does not read the note at all. An animal counts as special
needs only when its status is In Rehabilitation, in either stored spelling, or it carries the tag
"Under Veterinary Care". Of the seed pets, Tuah and Comel keep the caution and the other eight lose it.

The same change made the easy-temperament tags whole-tag matches: Gentle, Friendly, Easy-going and
Easy. They were a substring test that rewarded "Unfriendly", "Uneasy", "Not gentle" and "Apartment
Friendly".

**Rejected: guessing from the note's words,** which brief #342 proposed. Notes such as "Senior blood
panel clear. Takes glucosamine for mild joint stiffness." have no clear answer, and a wrong guess is
silent either way: a healthy animal is marked down, or a real condition is missed.

**Known limit.** An Available animal with a real condition gets no caution in the quiz until staff tag
it "Under Veterinary Care". The note itself still shows on the pet's page.

Reverse if staff get a structured special-needs field, which would be a better source than either.

Pinned by `tests/unit/matchQuizExperience.test.ts`.
