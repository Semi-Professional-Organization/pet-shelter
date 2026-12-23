import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signInAsAdmin } from "../setup/authSession";
import { getApplications } from "@/actions/applications";
import { getAdminPets, getPetById, getPublicPets } from "@/actions/pets";
import { generateStaticParams } from "@/app/pets/[id]/page";
import {
  getPrismaDouble,
  makeDbApplication,
  makeDbPet,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";

/**
 * Tier 3a — a failed read is not answered with demo records on the staff boards (#271), nor on a
 * profile page, which Next.js saves (#203).
 *
 * Strict mode is off and `DATABASE_URL` is set, as in production. Strict mode rethrows before any
 * fallback, so the broken code would pass there.
 *
 * On the boards the sign-in check still answers. When it cannot, the section gate already refuses
 * (`tests/unit/security/outageIsNotADenial.test.ts`); what is left is a board whose own query fails.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

const DOWN = new Error("connect ECONNREFUSED: Failing row contains (880101-14-5678)");
/** In `pets.json`, so the in-memory copy can answer for it. */
const DEMO_ID = "pet-001";
const REAL_ID = "itest-real";

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  await signInAsAdmin();
  vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the staff boards", () => {
  it("refuse when the pets cannot be read", async () => {
    double.pet.findMany.mockRejectedValue(DOWN);

    await expect(getAdminPets()).rejects.toMatchObject({ name: "DatabaseReadError" });
  });

  it("refuse when the applications cannot be read", async () => {
    double.adoptionApplication.findMany.mockRejectedValue(DOWN);

    await expect(getApplications()).rejects.toMatchObject({ name: "DatabaseReadError" });
  });

  it("refuse, rather than count no applications for an animal, when only the applications fail", async () => {
    double.pet.findMany.mockResolvedValue([makeDbPet({ id: REAL_ID })]);
    double.adoptionApplication.findMany.mockRejectedValue(DOWN);

    await expect(getAdminPets()).rejects.toMatchObject({ name: "DatabaseReadError" });
  });

  it("refuse without writing the database's own text to the log or the error", async () => {
    // A thrown error is printed whole by Next.js, its cause included.
    double.adoptionApplication.findMany.mockRejectedValue(DOWN);

    const error = await getApplications().then(
      () => undefined,
      (e: Error) => e
    );

    expect(error).toBeInstanceOf(Error);
    expect(error?.cause).toBeUndefined();
    expect(String(error?.stack)).not.toContain("880101");
    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("880101");
  });

  it("show the shelter's records when the database answers", async () => {
    double.pet.findMany.mockResolvedValue([makeDbPet({ id: REAL_ID })]);
    double.adoptionApplication.findMany.mockResolvedValue([makeDbApplication({ petId: REAL_ID })]);

    expect(await getAdminPets()).toMatchObject([{ id: REAL_ID, applicationCount: 1 }]);
    expect(await getApplications()).toMatchObject([{ petId: REAL_ID }]);
  });

  it("still show the demo records with no database configured, where they are the whole store", async () => {
    vi.stubEnv("DATABASE_URL", "");
    double.pet.findMany.mockRejectedValue(DOWN);
    double.adoptionApplication.findMany.mockRejectedValue(DOWN);

    expect((await getAdminPets()).length).toBeGreaterThan(0);
    expect((await getApplications()).length).toBeGreaterThan(0);
  });
});

describe("a pet profile", () => {
  it.each([
    ["the demo animal the copy holds", DEMO_ID],
    // This one was "not found", and Next.js kept that answer after the database recovered.
    ["an animal the copy does not hold", REAL_ID],
  ])("fails, so that no page is saved, for %s", async (_name, id) => {
    double.pet.findUnique.mockRejectedValue(DOWN);

    await expect(getPetById(id)).rejects.toMatchObject({ name: "PetStoreUnavailableError" });
  });

  it("is not found when the database answers that it has no such animal", async () => {
    double.pet.findUnique.mockResolvedValue(null);

    expect(await getPetById(DEMO_ID)).toBeNull();
  });

  it("is saved by a build for each animal the shelter shows", async () => {
    double.pet.findMany.mockResolvedValue([
      makeDbPet({ id: REAL_ID }),
      makeDbPet({ id: "itest-archived", isArchived: true }),
    ]);

    expect(await generateStaticParams()).toEqual([{ id: REAL_ID }]);
  });

  it("is not saved by a build that cannot read the animals", async () => {
    double.pet.findMany.mockRejectedValue(DOWN);

    expect(await generateStaticParams()).toEqual([]);
  });

  it("is still served from the demo records with no database configured", async () => {
    vi.stubEnv("DATABASE_URL", "");
    double.pet.findMany.mockRejectedValue(DOWN);

    expect(await getPetById(DEMO_ID)).toMatchObject({ id: DEMO_ID });
    expect(await generateStaticParams()).toContainEqual({ id: DEMO_ID });
  });
});

describe("the pages that load on every visit", () => {
  it("still list the demo animals during an outage, by the decision of 2026-10-27", async () => {
    double.pet.findMany.mockRejectedValue(DOWN);

    expect((await getPublicPets()).some((pet) => pet.id === DEMO_ID)).toBe(true);
  });
});
