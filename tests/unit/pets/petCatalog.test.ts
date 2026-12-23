import { describe, it, expect } from "vitest";

import {
  PET_TRACK_SEQUENCE,
  buildPetStatusFilterOptions,
  buildPetTrackOptions,
  buildPopulatedStatusFilterOptions,
  buildVisibleStatusFilterOptions,
  buildVisibleTrackOptions,
  getPetTrack,
  isPetTrack,
  matchesTrackFilter,
  type PetTrack,
} from "@/lib/presentation/petStatusPresentation";
import { PET_STATUS_VALUES, SIZE_VALUES, SPECIES_VALUES, petFilterSchema } from "@/lib/validations/pet";
import { genderLabelArgs } from "@/lib/presentation/petLabels";
import { AGE_BANDS } from "@/lib/domain/petAge";
import { matchesPetSearch } from "@/lib/domain/petSearch";
import { insertServerPet } from "@/lib/server/petRepository";
import { getPets, getPublicPets, getPetById } from "@/actions/pets";
import { TEST_ADMIN_ACTOR } from "../../setup/authSession";
import { Pet, PetStatus } from "@/types/pet";

/**
 * The catalogue's two derived axes: the track tab strip, and the status options scoped inside
 * it. Both are built from the population on screen rather than hand-listed, which is the
 * property these tests exist to hold — the public gallery previously hand-listed three of the
 * four statuses and omitted "Adopted", the same omission `buildPetStatusFilterOptions` was
 * written after it happened to the admin table.
 */

function makeCatalogPet(overrides: Partial<Pet> = {}): Pet {
  return {
    id: "pet-catalog-001",
    name: "Comel",
    species: "dog",
    breed: "Malaysian Local Mixed",
    age: "2 years",
    ageCategory: "adult",
    gender: "Female",
    size: "Medium",
    weight: "12 kg",
    tags: ["Gentle"],
    description: "Surrendered by a family relocating out of Selangor.",
    rescueStory: "Handed in at the PJ shelter gate in March 2026.",
    image: "https://images.hopeforstrays.org/comel.jpg",
    status: "Available",
    medical: {
      vaccinated: true,
      microchipped: true,
      spayedNeutered: true,
    },
    compatibility: {
      goodWithDogs: true,
      goodWithCats: true,
      goodWithKids: true,
      energyLevel: "Moderate",
    },
    intakeDate: "2026-03-11",
    adoptionFee: "RM 150",
    ...overrides,
  };
}

/** A population is only ever described by status here; nothing else affects a track. */
function population(...statuses: PetStatus[]): { status: PetStatus }[] {
  return statuses.map((status) => ({ status }));
}

describe("getPetTrack", () => {
  it("files Available and Pending under one adoptable track", () => {
    // Pending is a stage of the adoption journey, not a section of its own. The detail page
    // already renders it as "Adoption Pending" on the adopt button rather than hiding the
    // button, and the catalogue has to agree with the page it links to.
    expect(getPetTrack("Available")).toBe("adoptable");
    expect(getPetTrack("Pending")).toBe("adoptable");
  });

  it("files both rehabilitation spellings under the rehabilitation track", () => {
    // The legacy alias must be indistinguishable, or animals stored under one spelling
    // disappear from the tab that exists for them.
    expect(getPetTrack("In Rehabilitation")).toBe("rehabilitation");
    expect(getPetTrack("Rehabilitation")).toBe("rehabilitation");
  });

  it("files Adopted under alumni", () => {
    expect(getPetTrack("Adopted")).toBe("alumni");
  });

  it("gives every declared status a track in the declared sequence", () => {
    // The non-brittleness claim, stated as a test: a status added to PRESENTATIONS without a
    // usable track would fail here rather than silently vanishing from every tab. This is the
    // check that makes "add one field and the UI follows" true rather than aspirational.
    for (const status of PET_STATUS_VALUES) {
      expect(PET_TRACK_SEQUENCE).toContain(getPetTrack(status));
    }
  });
});

describe("buildPetTrackOptions", () => {
  it("omits tracks nobody is in", () => {
    // A shelter that has never rehomed an animal must not be shown an "Adopted" tab that
    // leads to an empty grid.
    const options = buildPetTrackOptions(population("Available", "Available"));

    expect(options.map((option) => option.value)).toEqual(["adoptable"]);
  });

  it("counts every supplied animal exactly once", () => {
    const pets = population("Available", "Pending", "In Rehabilitation", "Rehabilitation", "Adopted");

    const total = buildPetTrackOptions(pets).reduce((sum, option) => sum + option.count, 0);

    expect(total).toBe(pets.length);
  });

  it("counts the two adoptable statuses together and both rehab spellings together", () => {
    const options = buildPetTrackOptions(
      population("Available", "Pending", "In Rehabilitation", "Rehabilitation", "Adopted")
    );
    const countFor = (track: PetTrack) => options.find((o) => o.value === track)?.count;

    expect(countFor("adoptable")).toBe(2);
    expect(countFor("rehabilitation")).toBe(2);
    expect(countFor("alumni")).toBe(1);
  });

  it("offers adoption first and alumni last", () => {
    const options = buildPetTrackOptions(population("Adopted", "In Rehabilitation", "Available"));

    // Ordering follows PET_TRACK_SEQUENCE, not the order animals happen to arrive in.
    expect(options.map((option) => option.value)).toEqual([
      "adoptable",
      "rehabilitation",
      "alumni",
    ]);
  });

  it("returns nothing for an empty population", () => {
    expect(buildPetTrackOptions([])).toEqual([]);
  });

  it("labels tracks with their own keys rather than borrowing a status label", () => {
    const options = buildPetTrackOptions(population("Available", "In Rehabilitation", "Adopted"));

    // "Adoptable" spans Available and Pending, so it cannot borrow either one's key without
    // becoming wrong the moment the other is the only one present.
    expect(options.map((option) => option.labelKey)).toEqual([
      "pets.trackAdoptable",
      "pets.trackRehabilitation",
      "pets.trackAlumni",
    ]);
  });
});

describe("matchesTrackFilter", () => {
  it("matches everything under the default", () => {
    // "all" is the default rather than "adoptable" because PetGallery also mounts on the home
    // page without filter controls; a track default would silently hide animals under care.
    for (const status of PET_STATUS_VALUES) {
      expect(matchesTrackFilter(status, "all")).toBe(true);
    }
  });

  it("keeps a Pending animal inside the adoptable track", () => {
    expect(matchesTrackFilter("Pending", "adoptable")).toBe(true);
    expect(matchesTrackFilter("Pending", "rehabilitation")).toBe(false);
  });

  it("matches the legacy alias against the rehabilitation track", () => {
    expect(matchesTrackFilter("Rehabilitation", "rehabilitation")).toBe(true);
  });

  it("treats an unrecognised track value as no filter", () => {
    // `?track=Adoptable` with the wrong case, or a stale link to a track that no longer exists.
    // Failing closed would empty the grid with no tab marked active — a filter that hides
    // everything and does not admit to being on.
    for (const bogus of ["Adoptable", "rehab", "xyz", ""]) {
      expect(matchesTrackFilter("Available", bogus)).toBe(true);
      expect(matchesTrackFilter("Adopted", bogus)).toBe(true);
    }
  });

  it("recognises exactly the declared tracks", () => {
    expect(PET_TRACK_SEQUENCE.every((track) => isPetTrack(track))).toBe(true);
    expect(isPetTrack("all")).toBe(false);
    expect(isPetTrack("Adoptable")).toBe(false);
  });

  it("excludes an adopted animal from both support tracks", () => {
    expect(matchesTrackFilter("Adopted", "adoptable")).toBe(false);
    expect(matchesTrackFilter("Adopted", "rehabilitation")).toBe(false);
    expect(matchesTrackFilter("Adopted", "alumni")).toBe(true);
  });
});

describe("buildPopulatedStatusFilterOptions", () => {
  it("drops the empty buckets that the admin builder deliberately keeps", () => {
    const pets = population("Available", "Available");

    const admin = buildPetStatusFilterOptions(pets);
    const publicFacing = buildPopulatedStatusFilterOptions(pets);

    // Staff want to see that a bucket is empty; a visitor wants no filter that matches
    // nothing. Two named policies over one count, rather than a `.filter()` remembered at
    // one of the two call sites.
    expect(admin.length).toBeGreaterThan(publicFacing.length);
    expect(publicFacing.map((option) => option.value)).toEqual(["Available"]);
  });

  it("never offers an option that would empty the grid", () => {
    const options = buildPopulatedStatusFilterOptions(
      population("Available", "Pending", "Adopted")
    );

    expect(options.every((option) => option.count > 0)).toBe(true);
  });
});

describe("buildVisibleStatusFilterOptions", () => {
  it("keeps the selected status visible at zero once another filter empties it", () => {
    // Narrowing species while filtered to Pending can leave the status select holding a value
    // no option carries; the browser then renders it blank and the grid empties with nothing on
    // screen admitting why.
    const options = buildVisibleStatusFilterOptions(population("Available"), "Pending");

    const pending = options.find((option) => option.value === "Pending");
    expect(pending).toBeDefined();
    expect(pending?.count).toBe(0);
  });

  it("still drops empty buckets the visitor is not standing in", () => {
    const options = buildVisibleStatusFilterOptions(population("Available"), "all");

    expect(options.map((option) => option.value)).toEqual(["Available"]);
  });

  it("does not duplicate a selected status that is populated", () => {
    const options = buildVisibleStatusFilterOptions(population("Available"), "Available");

    expect(options.filter((option) => option.value === "Available")).toHaveLength(1);
  });

  it("keeps the selected rehabilitation spelling without adding its alias", () => {
    const options = buildVisibleStatusFilterOptions(population("Available"), "Rehabilitation");

    // The canonical option is what the select offers; the alias must not appear beside it.
    expect(options.map((option) => option.value)).toEqual(["Available", "In Rehabilitation"]);
  });
});

describe("buildVisibleTrackOptions", () => {
  it("keeps the selected track at zero once other filters empty it", () => {
    // Picking Cats while on the Adopted track can leave no adopted animal in view.
    // `buildPetTrackOptions` drops empty tracks, so the selected tab used to vanish: no tab
    // active, an empty grid, and nothing on screen admitting a track was still applied.
    const options = buildVisibleTrackOptions(population("Available", "In Rehabilitation"), "alumni");

    const alumni = options.find((option) => option.value === "alumni");
    expect(alumni).toBeDefined();
    expect(alumni?.count).toBe(0);
  });

  it("slots the kept track into sequence order rather than appending it", () => {
    const options = buildVisibleTrackOptions(population("Adopted"), "adoptable");

    expect(options.map((option) => option.value)).toEqual(["adoptable", "alumni"]);
  });

  it("adds nothing when the selected track is populated, or is all, or is not a track", () => {
    const pets = population("Available", "Adopted");
    const populated = buildPetTrackOptions(pets);

    expect(buildVisibleTrackOptions(pets, "adoptable")).toEqual(populated);
    expect(buildVisibleTrackOptions(pets, "all")).toEqual(populated);
    // An unrecognised track resolves to "all" upstream; it must not conjure a tab here either.
    expect(buildVisibleTrackOptions(pets, "Adoptable")).toEqual(populated);
  });

  it("keeps the counts summing to the population", () => {
    const pets = population("Available", "Pending");

    const total = buildVisibleTrackOptions(pets, "rehabilitation").reduce(
      (sum, option) => sum + option.count,
      0
    );

    // The kept track carries zero, so the "All" tab — summed from these — stays honest.
    expect(total).toBe(pets.length);
  });
});

describe("genderLabelArgs", () => {
  it("labels the two recorded sexes", () => {
    expect(genderLabelArgs("Male")).toEqual(["common.male", "Male"]);
    expect(genderLabelArgs("Female")).toEqual(["common.female", "Female"]);
  });

  it("returns a real dictionary key for any string the column might hold", () => {
    // The column is free text. The lookup this replaced returned `undefined` for anything outside
    // the two canonical values, and `t()` calls `.split` on its key — so one row stored as "male"
    // crashed the whole catalogue. Every input must come back with one of the two real keys.
    //
    // Deliberately *not* asserted: which of the two. A stored "male" currently labels as Female,
    // which is wrong for that row and kept only so the four components agree; pinning it here
    // would turn a known inaccuracy into a requirement.
    // Checked as a pair: a key and fallback that disagree would render "Jantan" in Malay and
    // "Female" wherever the fallback is used, and checking each half on its own lets that through.
    for (const stored of ["male", "MALE", "Unknown", "", " Male"]) {
      expect([
        ["common.male", "Male"],
        ["common.female", "Female"],
      ]).toContainEqual(genderLabelArgs(stored));
    }
  });
});

describe("petFilterSchema", () => {
  it("accepts every value the form schema and the UI offer", () => {
    // `resolveFilters` resets any value this schema rejects to "all", silently. So a value the age
    // select renders but this schema does not list would snap the select back with the grid
    // unchanged. The enums are built from the shared lists; this pins that they still are.
    for (const band of AGE_BANDS) {
      expect(petFilterSchema.shape.ageCategory.safeParse(band).success).toBe(true);
    }
    for (const species of SPECIES_VALUES) {
      expect(petFilterSchema.shape.species.safeParse(species).success).toBe(true);
    }
    for (const size of SIZE_VALUES) {
      expect(petFilterSchema.shape.size.safeParse(size).success).toBe(true);
    }
  });
});

describe("matchesPetSearch", () => {
  const pet = { name: "Luna", breed: "Local Mixed", description: "Shy at first.", tags: ["Gentle"] };

  it("matches name, breed, description and tags, ignoring case", () => {
    for (const query of ["luna", "MIXED", "shy", "gentle"]) {
      expect(matchesPetSearch(pet, query)).toBe(true);
    }
    expect(matchesPetSearch(pet, "retriever")).toBe(false);
  });

  it("ignores surrounding whitespace, so a typed trailing space does not empty the grid", () => {
    expect(matchesPetSearch(pet, "  luna ")).toBe(true);
  });

  it("treats an empty or all-whitespace query as no search", () => {
    expect(matchesPetSearch(pet, "")).toBe(true);
    expect(matchesPetSearch(pet, "   ")).toBe(true);
  });
});

// No `signInAsAdmin()` in the two describes below, deliberately. `insertServerPet` is handed
// `TEST_ADMIN_ACTOR` directly, so arranging a fixture needs no session — and both reads under
// test are classified INTENTIONALLY_PUBLIC in `tests/unit/serverActionAuth.test.ts`. With an
// admin session in the jar these would keep passing if either read grew an authorization gate,
// which is the one thing they exist to notice. They run as a stranger.
describe("public catalogue reads", () => {
  /**
   * A server action is a public endpoint, and its declared parameters do not bind a caller who
   * builds the request by hand. These arguments are what the filter it once took would have thrown
   * on (`{ search: 123 }`) or emptied the list over (`{ species: "Dog" }`).
   */
  it.each([
    [{ search: 123 }],
    [{ species: "Dog" }],
    [{ gender: "Male", status: "Pending", isArchived: true }],
    [null],
    ["archived"],
  ])("ignores a crafted argument, %j, and still leaves archived animals out", async (argument) => {
    await insertServerPet(makeCatalogPet({ id: "pet-catalog-on-show" }), TEST_ADMIN_ACTOR);
    await insertServerPet(
      makeCatalogPet({ id: "pet-catalog-archived", gender: "Male", isArchived: true }),
      TEST_ADMIN_ACTOR
    );
    const everyone = await getPublicPets();
    expect(everyone.map((p) => p.id)).toContain("pet-catalog-on-show");
    expect(everyone.map((p) => p.id)).not.toContain("pet-catalog-archived");

    for (const action of [getPublicPets, getPets]) {
      const untyped = action as unknown as (argument: unknown) => Promise<Pet[]>;
      expect(await untyped(argument)).toEqual(everyone);
    }
  });
});

describe("getPetById", () => {
  it("returns an active animal", async () => {
    await insertServerPet(makeCatalogPet({ id: "pet-catalog-active" }), TEST_ADMIN_ACTOR);

    expect(await getPetById("pet-catalog-active")).toMatchObject({ id: "pet-catalog-active" });
  });

  it("returns null for an archived animal", async () => {
    // Tier 2: the predicate only. This arranges and reads the same in-memory mirror, so it
    // cannot see whether the action reaches the database at all — the half of the leak that
    // actually shipped. `tests/integration/softDeleteFiltering.test.ts` covers that against a
    // persisted row, and fails if the action goes back to the synchronous reader.
    await insertServerPet(
      makeCatalogPet({ id: "pet-catalog-archived", isArchived: true }),
      TEST_ADMIN_ACTOR
    );

    expect(await getPetById("pet-catalog-archived")).toBeNull();
  });

  it("returns null for an id that does not exist", async () => {
    expect(await getPetById("pet-catalog-no-such-id")).toBeNull();
  });
});
