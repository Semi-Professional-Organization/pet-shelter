# The match quiz is in English on the Malay site

**Status:** open · opened 2026-12-23 · found while translating pet ages

`src/components/features/pets/PetMatchQuiz.tsx` never reads the language. On the Malay site its
questions, answers and results are all English, including each match's age, sex, size and energy.
The Malay ages added on 2026-12-23 stop short of it, because one Malay word in an English screen reads
worse than none.

**Settles when:** the quiz is translated and its Malay checked by a speaker. `petAgeLabel` in
`src/lib/domain/petAge.ts` already gives the age.
