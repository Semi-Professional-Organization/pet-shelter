import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import committedApplications from "@/data/applications.json";
import { getPrismaDouble, makeDbApplication, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import type { AdoptionApplication } from "@prisma/client";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

/**
 * Tier 3a — the public tracking lookup answers from the database, and says nothing it should not.
 *
 * Three defects, all on the anonymous `/applications/track` path:
 *
 * - #206: the two single-application readers fell through to the `applications.json` mirror when
 *   the database answered with no row, so a healthy database served the demo application
 *   `app-001` to anyone holding its public id and email.
 * - #300: the lookup upper-cased what the applicant typed before matching it against `id`, which
 *   Postgres compares case-sensitively. Application ids are lower case, so every emailed tracking
 *   link (`getTrackingUrl` builds them from the id) missed whenever a database answered.
 * - #299: the lookup's catch returned `err.message`, so a short reference code got Zod's
 *   serialised issue array and any unexpected throw printed its own text to the public.
 *
 * Every case below fails against `src/actions/applications.ts` and
 * `src/lib/server/applicationRepository.ts` as they stood on 2026-12-16.
 */
let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(() => {
  resetPrismaDouble(double);
});

const FIXTURE = committedApplications[0];

/**
 * Answers `findFirst` as Postgres would: a row matches a clause only when the value is equal,
 * case and all. The double's default (`null` for everything) would pass a lookup that sent the
 * wrong case, which is the defect under test.
 */
function databaseHolds(row: AdoptionApplication) {
  double.adoptionApplication.findFirst.mockImplementation(
    async (args?: { where?: { OR?: Array<{ id?: unknown; referenceCode?: unknown }> } }) =>
      args?.where?.OR?.some(
        (clause) =>
          (clause.id !== undefined && clause.id === row.id) ||
          (clause.referenceCode !== undefined && clause.referenceCode === row.referenceCode)
      )
        ? row
        : null
  );
}

describe("the single-application readers take an empty read as an answer (#206)", () => {
  it("guards the test: the fixture is a real applications.json record", () => {
    expect(FIXTURE).toMatchObject({ id: "app-001", email: expect.stringContaining("@") });
  });

  it("finds no application by id when the database holds none, whatever the fixtures hold", async () => {
    const { findServerApplicationByIdAsync } = await import("@/lib/server/applicationRepository");

    expect(await findServerApplicationByIdAsync(FIXTURE.id)).toBeNull();
    expect(double.adoptionApplication.findUnique).toHaveBeenCalledTimes(1);
  });

  it("finds no application by reference when the database holds none", async () => {
    const { findServerApplicationByReferenceAsync } = await import("@/lib/server/applicationRepository");

    expect(await findServerApplicationByReferenceAsync(FIXTURE.id)).toBeNull();
    expect(double.adoptionApplication.findFirst).toHaveBeenCalledTimes(1);
  });

  it("tells the public tracker nothing about the demo application", async () => {
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: FIXTURE.id, email: FIXTURE.email });

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).toMatch(/No application matching this reference code/);
  });

  it("still reads the mirror when the query fails outside strict mode", async () => {
    // Proves the fallback survived: "returns null" also passes against a reader that lost it.
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");
    double.adoptionApplication.findUnique.mockRejectedValue(new Error("connection refused"));
    double.adoptionApplication.findFirst.mockRejectedValue(new Error("connection refused"));
    const { findServerApplicationByIdAsync, findServerApplicationByReferenceAsync } = await import(
      "@/lib/server/applicationRepository"
    );

    expect((await findServerApplicationByIdAsync(FIXTURE.id))?.id).toBe(FIXTURE.id);
    expect((await findServerApplicationByReferenceAsync(FIXTURE.id))?.id).toBe(FIXTURE.id);
  });
});

describe("the tracking lookup finds an application by its own id (#300)", () => {
  const ROW = makeDbApplication({
    id: "app-3f2b8c1e-9a4d-4c6b-8e21-5d7f0a9b1c2d",
    referenceCode: "HFS-APP-202612-K7QM",
    email: "tracker@example.test",
    petId: null,
  });

  it("matches the lower-case id an emailed tracking link carries", async () => {
    databaseHolds(ROW);
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: ROW.id, email: ROW.email });

    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ success: true, data: { id: ROW.id, referenceCode: ROW.referenceCode } });
  });

  it("matches an id typed in capitals", async () => {
    databaseHolds(ROW);
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: ROW.id.toUpperCase(), email: ROW.email });

    expect(result).toMatchObject({ success: true, data: { id: ROW.id } });
  });

  it("still matches the reference code typed in lower case without its dashes", async () => {
    databaseHolds(ROW);
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: "hfsapp202612k7qm", email: ROW.email });

    expect(result).toMatchObject({ success: true, data: { id: ROW.id } });
  });
});

describe("the tracking lookup's errors are written for the public (#299)", () => {
  it("answers a short reference code with the validation message, not Zod's issue array", async () => {
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: "ab", email: "someone@example.test" });

    expect(result).toEqual({
      success: false,
      error: "Please enter your application reference code (e.g. HFS-APP-202609-K7QM)",
    });
  });

  it("answers a malformed email with its own message", async () => {
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: "HFS-APP-202612-K7QM", email: "not-an-email" });

    expect(result).toEqual({ success: false, error: "Please enter a valid email address" });
  });

  it("answers an unexpected failure with a fixed message, never the error's own text", async () => {
    // Strict mode rethrows a failed read, so this reaches the action's catch as any
    // unexpected throw would.
    double.adoptionApplication.findFirst.mockRejectedValue(
      new Error("connect ECONNREFUSED db-internal.example:5432 (prisma.adoptionApplication.findFirst)")
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { lookupApplicationStatusAction } = await import("@/actions/applications");

    const result = await lookupApplicationStatusAction({ referenceId: "HFS-APP-202612-K7QM", email: "someone@example.test" });

    expect(result.success).toBe(false);
    expect(result.error).not.toMatch(/ECONNREFUSED|db-internal|prisma/i);
    expect(result.error).toMatch(/could not look up your application/i);
    // Staff still get the cause.
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
