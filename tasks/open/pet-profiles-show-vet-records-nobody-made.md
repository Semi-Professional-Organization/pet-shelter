# Pet profiles show vet records nobody made

**Status:** CONFIRMED · opened 2026-12-24 · read from the code in the review of #335

For an animal with no recorded medical events, `getPetMedicalTimeline`
(`src/lib/domain/medicalTimeline.ts`) makes up to six. It dates them from the intake date and marks
each one verified, with a named vet. Two are shown for every animal, whatever staff entered:

- a clear physical examination on the day of intake;
- a negative disease test two days later: parvovirus and distemper for a dog, FIV and FeLV for a cat.

The published animals had no medical events in the database on 2026-12-23, so all of them get these.
The quick view does this today. The profile showed the sample records in `src/data/pets.json` instead,
which are invented too and also include negative tests. Since #307 it shows the made-up ones.

**What it costs.** An adopter can take a cat home beside other cats because the page says its FIV test
was negative, when nobody recorded a test. The only way to find out is to ask the shelter.

**The fix:** show only recorded events, and say "No vet records yet" when there are none. The
vaccinated, neutered and microchipped marks that staff do set are shown above the timeline already.

**Settles when:** no page shows a medical event that staff did not record.
