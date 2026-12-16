import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from "vitest";
import initialPets from "@/data/pets.json";
import {
  getPrismaDouble,
  makeDbPet,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
import { signInAsAdmin } from "../setup/authSession";
import { createPet, toggleArchivePet, updatePet, updatePetStatus } from "@/actions/pets";
import { findServerPetById } from "@/lib/server/petRepository";
import { getAuditLogs } from "@/lib/domain/auditLog";
import type { PetFormInput } from "@/lib/validations/pet";

/**
 * Tier 3a: an admin pet write is reported as saved only when the database confirmed it.
 *
 * - #204: with a database configured, a failed create, edit, status change or archive used to be
 *   swallowed outside strict mode, mirrored and audited, and reported as saved. It is refused now,
 *   with nothing mirrored and nothing audited.
 * - #292: the archive looked in the mirror, fell back to a lookup that trims, and wrote the
 *   caller's raw id, so a padded id "archived" nothing and reported success.
 * - #297, #304: a new pet's id was `pet-${Date.now()}`, minted again by the browser; it is a UUID
 *   minted once by the server, and the pet returned is the pet inserted.
 *
 * Non-strict with `DATABASE_URL` set, production's shape: strict mode rethrows before any swallow,
 * and would pass against the broken code.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

const PET_ID = "pet-001";
const fixture = initialPets.find((p) => p.id === PET_ID)!;
const NOT_SAVED = /did not confirm this change, so nothing was saved/;

/** A connection failure as Prisma raises it: not a miss, not a conflict. */
const outage = () => Object.assign(new Error("Can't reach database server at db.internal:5432"), { code: "P1001" });
/** "No row matched", as `prisma.pet.update` raises it. */
const missing = () => Object.assign(new Error("Record to update not found."), { code: "P2025" });

const form = (): PetFormInput => ({
  name: "Probe",
  species: "dog",
  breed: "Labrador Mix",
  birthDate: "2024-06-12",
  gender: "Female",
  size: "Medium",
  weight: "22 kg",
  status: "Available",
  adoptionFee: "Free",
  description: "Submitted by this write.",
  rescueStory: "Submitted rescue story.",
  image: "https://example.test/row.jpg",
  tags: ["House-Trained"],
  intakeDate: "2026-06-12",
});

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");
  double.pet.findUnique.mockImplementation(async (args: { where: { id: string } }) =>
    args.where.id === PET_ID ? makeDbPet({ id: PET_ID, name: fixture.name, status: "Available" }) : null
  );
  double.pet.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await signInAsAdmin();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const petAudits = () => getAuditLogs(50).filter((e) => e.entity === "Pet");

describe("a database outage refuses every admin pet write (#204)", () => {
  it("an edit", async () => {
    double.pet.update.mockRejectedValue(outage());

    const result = await updatePet(PET_ID, form());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(NOT_SAVED);
    // Staff see no host, no query.
    expect(result.error).not.toMatch(/db\.internal/);
    // The read put the database's copy in the mirror; the refused edit did not follow it there.
    expect(findServerPetById(PET_ID)?.description).not.toBe("Submitted by this write.");
    expect(petAudits()).toEqual([]);
  });

  it("a status change", async () => {
    double.pet.updateMany.mockRejectedValue(outage());

    const result = await updatePetStatus(PET_ID, "Pending");

    expect(result).toEqual({ success: false, error: expect.stringMatching(NOT_SAVED) });
    expect(findServerPetById(PET_ID)?.status).toBe(fixture.status);
    expect(petAudits()).toEqual([]);
  });

  it("an archive, so a 'take this down' is never reported done when it was not", async () => {
    double.pet.update.mockRejectedValue(outage());

    const result = await toggleArchivePet(PET_ID, true);

    expect(result).toEqual({ success: false, error: expect.stringMatching(NOT_SAVED) });
    expect(findServerPetById(PET_ID)?.isArchived).toBeFalsy();
    expect(petAudits()).toEqual([]);
  });

  it("a create, so the admin table never adopts an id the database did not store", async () => {
    double.pet.create.mockRejectedValue(outage());

    const result = await createPet(form());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(NOT_SAVED);
    expect(result.data).toBeUndefined();
    expect(findServerPetById(String(double.pet.create.mock.calls[0][0].data.id))).toBeNull();
    expect(petAudits()).toEqual([]);
  });

  it("still writes to memory with no database configured, as the offline app always has", async () => {
    vi.stubEnv("DATABASE_URL", "");
    double.pet.update.mockRejectedValue(Object.assign(new Error("no database"), { code: "P1001" }));

    const result = await toggleArchivePet(PET_ID, true);

    expect(result).toEqual({ success: true });
    expect(findServerPetById(PET_ID)?.isArchived).toBe(true);
  });
});

describe("an archive writes the id it found, and only that (#292)", () => {
  it.each([" pet-001", "PET-001", "pet-001 "])("refuses %j as not found, and writes nothing", async (id) => {
    const result = await toggleArchivePet(id, true);

    expect(result).toEqual({ success: false, error: "Pet not found" });
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(petAudits()).toEqual([]);
  });

  it("writes the stored id, and audits it", async () => {
    const result = await toggleArchivePet(PET_ID, true);

    expect(result).toEqual({ success: true });
    expect(double.pet.update).toHaveBeenCalledTimes(1);
    const { where, data } = double.pet.update.mock.calls[0][0];
    expect(where).toEqual({ id: PET_ID });
    expect(data).toEqual({ isArchived: true, deletedAt: expect.any(Date) });
    expect(petAudits()).toEqual([expect.objectContaining({ action: "PET_ARCHIVED", entityId: PET_ID })]);
  });

  it("reports a row deleted since it was read as not found, not as archived", async () => {
    double.pet.update.mockRejectedValue(missing());

    const result = await toggleArchivePet(PET_ID, true);

    expect(result).toEqual({ success: false, error: "Pet not found" });
    expect(findServerPetById(PET_ID)?.isArchived).toBeFalsy();
    expect(petAudits()).toEqual([]);
  });

  it("refuses rather than archive the mirror's copy when the database cannot be read", async () => {
    double.pet.findUnique.mockRejectedValue(outage());

    const result = await toggleArchivePet(PET_ID, true);

    expect(result.success).toBe(false);
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(findServerPetById(PET_ID)?.isArchived).toBeFalsy();
  });
});

describe("a new pet's id (#297, #304)", () => {
  it("is a UUID minted by the server, distinct within one millisecond", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 16, 12));

    const first = await createPet(form());
    const second = await createPet(form());

    expect(first.success && second.success).toBe(true);
    expect(first.data!.id).toMatch(/^pet-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(second.data!.id).not.toBe(first.data!.id);
  });

  it("is the id the database was given, so the admin table can edit the row it adopts", async () => {
    const result = await createPet(form());

    expect(double.pet.create).toHaveBeenCalledTimes(1);
    expect(double.pet.create.mock.calls[0][0].data.id).toBe(result.data!.id);
  });

  it("starts active whatever the payload says about archiving", async () => {
    const result = await createPet({ ...form(), isArchived: true, deletedAt: "not a date" } as PetFormInput);

    expect(result.success).toBe(true);
    expect(double.pet.create.mock.calls[0][0].data).toMatchObject({ isArchived: false, deletedAt: null });
  });
});
