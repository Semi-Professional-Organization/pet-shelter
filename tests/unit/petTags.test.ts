import { describe, expect, it } from "vitest";

import initialPetsData from "@/data/pets.json";
import { matchesPetSearch } from "@/lib/domain/petSearch";
import { matchesAdminPetFilters } from "@/lib/presentation/adminPetFilters";
import { getPlacementOptions } from "@/lib/presentation/petStatusPresentation";
import { buildPetPersistencePayload, mapDbPetToPet, type DbPetRecord } from "@/lib/server/petMappers";
import type { Pet } from "@/types/pet";

/**
 * Tags are free text, and some carry meaning: a foster placement, a training row, a quiz score.
 * Every reader recognises them by the key in `@/lib/domain/petTags`. The spellings it accepts are
 * pinned in `petTraining.test.ts`; this file pins that foster routing and the searches use it,
 * `matchQuizExperience.test.ts` that the quiz does, and `PetCard.test.tsx` that the card does.
 */
const pets = initialPetsData as unknown as Pet[];

/** What SQL or an import can leave in the column, whatever the type says. */
const WITH_NULL = [null, 7, "Gentle"] as unknown as string[];

describe("foster routing", () => {
  it.each([
    "needs-socialising",
    "needs_socialising",
    "Needs  Socialising",
    "NeedsSocialising",
    "needs-socializing",
    "Needs\u2013Socialising",
    "Needs Socialising\u200B",
    "Shy, Needs Socialising",
  ])("offers an available pet tagged %j for foster, not adoption", (tag) => {
    expect(getPlacementOptions({ status: "Available", tags: [tag] })).toEqual({ adopt: false, foster: true });
  });

  it.each(["Socialising", "No longer needs socialising"])("leaves %j open to adoption", (tag) => {
    expect(getPlacementOptions({ status: "Available", tags: [tag] })).toEqual({ adopt: true, foster: false });
  });

  it("does not throw on a NULL or non-string tag", () => {
    expect(getPlacementOptions({ status: "Available", tags: WITH_NULL }).adopt).toBe(true);
  });
});

describe.each([
  [
    "matchesPetSearch",
    (tags: string[], query: string) => matchesPetSearch({ name: "x", breed: "y", description: "z", tags }, query),
  ],
  [
    "matchesAdminPetFilters",
    (tags: string[], globalFilter: string) =>
      matchesAdminPetFilters(
        { name: "x", breed: "y", tags, species: "dog", status: "Available", isArchived: false },
        { globalFilter, statusFilter: "all", speciesFilter: "all" }
      ),
  ],
])("%s on tags", (_name, matches) => {
  it.each([
    ["House-Trained", "house trained"],
    ["House Trained", "house-trained"],
    ["house_trained", "House Trained"],
    ["Housetrained", "house trained"],
    ["House-Trained", "housetrained"],
    ["House-Trained", "house tr"],
    ["House\u2013Trained", "house trained"],
    ["House\u200B-Trained", "house trained"],
    ["House-Trained", "house\u2013trained"],
  ])("finds the tag %j when searching %j", (tag, query) => {
    expect(matches([tag], query)).toBe(true);
  });

  it.each([
    ["House-Trained", "train"],
    ["House-Trained", "e-t"],
    ["Good with Dogs", "with dog"],
    ["Not sure?", "sure?"],
    ["Low - Energy", "-"],
  ])("still finds the tag %j by the substring %j", (tag, query) => {
    expect(matches([tag], query)).toBe(true);
  });

  it.each([
    // "GentLE Old boy" contains "leo" only once the space is dropped.
    ["Gentle Old Boy", "leo"],
    ["Playful", "-"],
    ["Playful", "house trained"],
  ])("does not find the tag %j when searching %j", (tag, query) => {
    expect(matches([tag], query)).toBe(false);
  });

  it("skips a NULL or non-string tag instead of throwing, and still reads the rest", () => {
    expect(matches(WITH_NULL, "gentle")).toBe(true);
    expect(matches(WITH_NULL, "null")).toBe(false);
  });
});

describe("mapDbPetToPet", () => {
  it("drops NULL and non-string tags, so no reader receives one from the database", () => {
    const row = { id: "pet-x", ...buildPetPersistencePayload(pets[0]) };
    expect(mapDbPetToPet({ ...row, tags: WITH_NULL } as unknown as DbPetRecord).tags).toEqual(["Gentle"]);
  });
});
