import { describe, expect, it } from "vitest";

import initialPetsData from "@/data/pets.json";
import { calculatePetMatchScore } from "@/lib/domain/matchEngine";
import type { QuizAnswers } from "@/types/match";
import type { Pet } from "@/types/pet";

const pets = initialPetsData as unknown as Pet[];
const byName = (name: string) => pets.find((p) => p.name === name)!;

describe("match quiz, first-time owner", () => {
  const FIRST_TIMER: QuizAnswers = {
    housing: "landed_fenced_yard",
    household: "adults_only",
    existingPets: "none",
    dailyActivity: "moderate_30_60m",
    experience: "first_time",
  };
  const SPECIAL_NEEDS = expect.stringContaining("Requires special medical or dietary attention");
  const TEMPERAMENT = "Gentle & beginner-friendly demeanor makes them an easy first pet.";
  const score = (pet: Pet) => calculatePetMatchScore(pet, FIRST_TIMER);

  it.each([
    ["Bella", 25],
    ["Milo", 25],
    ["Luna", 20],
    ["Oliver", 25],
    ["Rocky", 25],
    ["Cleo", 20],
    ["Barnaby", 25],
    ["Daisy", 20],
  ])("scores %s %i without the special-needs caution", (name, experienceScore) => {
    expect(score(byName(name)).experienceScore).toBe(experienceScore);
    expect(score(byName(name)).cautions).not.toContainEqual(SPECIAL_NEEDS);
  });

  it.each(["Tuah", "Comel"])("scores %s 12 with the special-needs caution", (name) => {
    expect(score(byName(name)).experienceScore).toBe(12);
    expect(score(byName(name)).cautions).toContainEqual(SPECIAL_NEEDS);
  });

  it("covers every seed pet above", () => {
    expect(pets.map((p) => p.name).sort()).toEqual(
      ["Bella", "Milo", "Luna", "Oliver", "Rocky", "Cleo", "Barnaby", "Daisy", "Tuah", "Comel"].sort()
    );
  });

  /** An available, untagged animal with no note, so each case below turns on what it sets. */
  const luna = (overrides: Partial<Pet>): Pet => ({
    ...byName("Luna"),
    tags: [],
    medical: { ...byName("Luna").medical, specialNeeds: undefined },
    ...overrides,
  });

  it("does not read the medical note, whatever it says", () => {
    const noted = luna({ medical: { ...byName("Luna").medical, specialNeeds: "Insulin twice daily." } });
    expect(score(noted).experienceScore).toBe(20);
    expect(score(noted).cautions).not.toContainEqual(SPECIAL_NEEDS);
  });

  it("tells an experienced owner about seniority, not special requirements, when only a note exists", () => {
    const { reasons } = calculatePetMatchScore(byName("Barnaby"), { ...FIRST_TIMER, experience: "experienced_handler" });
    expect(reasons).toContain("Experienced home is wonderful for a dignified senior rescue.");
    expect(reasons).not.toContainEqual(expect.stringContaining("special requirements"));
  });

  it.each(["In Rehabilitation", "Rehabilitation"] as const)("counts the status %s as special needs", (status) => {
    expect(score(luna({ status })).experienceScore).toBe(12);
  });

  it.each(["Under Veterinary Care", "under-veterinary-care", "Under\u2013Veterinary\u2013Care", "Under Veterinary Care\u200B"])(
    "counts the tag %j as special needs, over an easy temperament",
    (tag) => {
      const result = score(luna({ tags: ["Gentle", tag] }));
      expect(result.experienceScore).toBe(12);
      expect(result.cautions).toContainEqual(SPECIAL_NEEDS);
    }
  );

  it.each(["Gentle", "Friendly", "Easy-going", "easy going", "easygoing", "Easy", "Shy, Gentle", "Easy\u2013going", "Gentle\u200B"])(
    "rewards the temperament tag %j",
    (tag) => {
      const result = score(luna({ tags: [tag] }));
      expect(result.experienceScore).toBe(25);
      expect(result.reasons).toContain(TEMPERAMENT);
    }
  );

  it.each(["Unfriendly", "Uneasy", "Not gentle", "Not friendly", "Non-friendly", "Apartment Friendly"])(
    "does not reward the tag %j",
    (tag) => {
      const result = score(luna({ tags: [tag] }));
      expect(result.experienceScore).toBe(20);
      expect(result.reasons).not.toContain(TEMPERAMENT);
    }
  );

  it("rewards house training recorded in a combined tag, as the Training row shows it", () => {
    expect(score(luna({ tags: ["Leash Trained, House-Trained"] })).experienceScore).toBe(25);
  });
});
