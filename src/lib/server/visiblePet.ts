import { Pet } from "@/types/pet";
import { findPetForWriteAsync, findServerPetByIdAsync } from "./petRepository";

/** The animal, or why the public may not have it. Each caller words its own refusal. */
export type VisiblePet =
  | { pet: Pet; hidden?: never }
  | { pet: null; hidden: "missing" | "archived" };

/**
 * One animal the public may see: it exists, carries exactly the requested id, and is not archived.
 * The one copy of a guard the profile page, the adoption form and sponsorship checkout share.
 *
 * **An outage throws `PetStoreUnavailableError`**, whoever asks. A path that records something must
 * not start from the `src/data/pets.json` demo animal
 * (`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`), and Next.js
 * saves the profile page, demo animal and all
 * (`tasks/decisions/2026-12-23-a-failed-read-is-not-shown-as-records.md`).
 *
 * **`forWrite`** picks the reader. The page needs the history `findServerPetByIdAsync` joins; the
 * adoption and sponsorship forms do not, so they read the row alone.
 *
 * **The exact-id check is not redundant.** Postgres compares ids case-sensitively and the in-memory
 * mirror does not, so where the mirror answers, with no database configured, `PET-001` finds
 * `pet-001`. It refuses a case-variant and nothing more: a fixture's own id, spelled as `pets.json`
 * spells it, still passes there.
 *
 * **Not the status.** What a visitor may apply for is `getPlacementOptions`, which the browser asks
 * too. The profile shows an animal of any status.
 *
 * In its own file, not `petRepository.ts`: suites that replace that module with a double of its
 * readers still run this guard over them.
 */
export async function findVisiblePetById(
  id: string,
  { forWrite = false }: { forWrite?: boolean } = {}
): Promise<VisiblePet> {
  const requested = id.trim();
  const pet = await (forWrite
    ? findPetForWriteAsync(requested)
    : findServerPetByIdAsync(requested, { onOutage: "refuse" }));
  if (!pet || pet.id !== requested) return { pet: null, hidden: "missing" };
  if (pet.isArchived) return { pet: null, hidden: "archived" };
  return { pet };
}
