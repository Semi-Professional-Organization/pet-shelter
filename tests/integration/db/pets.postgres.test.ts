import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { createPet, toggleArchivePet, updatePet, updatePetStatus } from "@/actions/pets";
import { findServerPetByIdAsync, getServerPetsAsync, updateServerPet } from "@/lib/server/petRepository";
import { flushAuditLogWrites } from "@/lib/domain/auditLog";
import { petFormSchema, type PetFormInput } from "@/lib/validations/pet";
import type { Pet } from "@/types/pet";
import { requireDatabaseUrl, assertDatabaseReachable } from "./support/database";

/**
 * The admin pet writes against a real PostgreSQL server (#214 and the CRUD batch beside it).
 *
 * Tier 3a pins these paths with a Prisma double, which can only agree with the reading it was built
 * from. This file is where the columns, the enum and the conditional writes are observed: a
 * status-only write that must null three rehabilitation columns and return the row, an edit that must
 * leave the archive pair (and its milliseconds) alone, a `where` on the enum status and on
 * `updatedAt`, and the enum itself.
 *
 * The admin session is stubbed: `verifyAdminSession` re-reads the member from `users`, which this
 * tier does not seed, and authorization is covered by the RBAC suites. Everything below the
 * session check runs for real.
 */
vi.mock("@/lib/security/adminSession", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/adminSession")>();
  return {
    ...actual,
    verifyAdminSession: vi.fn().mockResolvedValue({
      id: "usr-probe-pets",
      email: "probe.pets@example.test",
      name: "Probe Admin",
      role: "ADMIN",
      expiresAt: Date.now() + 3_600_000,
    }),
  };
});

/** Every pet this file creates is named with this, and only such pets are deleted. */
const PROBE_NAME = "PROBE-PETS-2999";

const form = (overrides: Partial<PetFormInput> = {}): PetFormInput => ({
  name: PROBE_NAME,
  species: "dog",
  breed: "Local Mixed",
  birthDate: "2024-06-12",
  gender: "Female",
  size: "Medium",
  weight: "18 kg",
  status: "Available",
  adoptionFee: "Free",
  description: "A probe animal written by the Postgres suite.",
  rescueStory: "Created and deleted by tests/integration/db/pets.postgres.test.ts.",
  image: "https://example.test/probe.jpg",
  tags: ["Probe"],
  intakeDate: "2026-06-12",
  ...overrides,
});

/** The form the admin dialog would open for `pet`, as `PetFormDialog`'s reset builds it. */
const formFor = (pet: Pet): PetFormInput => ({
  ...form(),
  status: pet.status,
  rehabStage: pet.rehabStage,
  rehabStageMs: pet.rehabStageMs,
  rehabProgressPercent: pet.rehabProgressPercent,
});

async function cleanProbePets(): Promise<void> {
  const probes = await prisma.pet.findMany({ where: { name: PROBE_NAME }, select: { id: true } });
  const ids = probes.map((p) => p.id);
  if (ids.length === 0) return;
  await prisma.auditLog.deleteMany({ where: { targetEntity: "Pet", targetId: { in: ids } } });
  await prisma.pet.deleteMany({ where: { id: { in: ids } } });
}

async function newProbe(overrides: Partial<PetFormInput> = {}): Promise<string> {
  const created = await createPet(form(overrides));
  expect(created.success, created.error).toBe(true);
  return created.data!.id;
}

const row = (id: string) => prisma.pet.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
  await cleanProbePets();
});

afterAll(async () => {
  await flushAuditLogWrites();
  await cleanProbePets();
  await disconnectPrisma();
});

describe("an admin pet through its life, on real columns", () => {
  it("creates under the id it returns, edits, leaves rehabilitation, archives and restores", async () => {
    // Create, under care: the id returned is the row's id (#304), and it is a UUID (#297).
    const id = await newProbe({
      status: "In Rehabilitation",
      rehabStage: "Hydrotherapy",
      rehabStageMs: "Hidroterapi",
      rehabProgressPercent: 40,
    });
    expect(id).toMatch(/^pet-[0-9a-f-]{36}$/);
    expect(await row(id)).toMatchObject({ status: "In_Rehabilitation", rehabProgressPercent: 40, isArchived: false });

    // Edit, from the status the form showed.
    const edited = await updatePet(
      id,
      { ...form({ status: "In Rehabilitation", rehabStage: "Hydrotherapy", rehabProgressPercent: 55 }), description: "Edited by the probe, still under care." },
      undefined,
      { status: "In Rehabilitation" }
    );
    expect(edited.success, edited.error).toBe(true);
    expect(await row(id)).toMatchObject({ description: "Edited by the probe, still under care.", rehabProgressPercent: 55 });

    // Out of rehabilitation from the table: the three columns are cleared (#208) ...
    const moved = await updatePetStatus(id, "Available", { status: "In Rehabilitation" });
    expect(moved.success, moved.error).toBe(true);
    expect(await row(id)).toMatchObject({
      status: "Available",
      rehabStage: null,
      rehabStageMs: null,
      rehabProgressPercent: null,
    });
    // ... so the pet read back opens in the edit form, and saves.
    const readBack = (await findServerPetByIdAsync(id))!;
    expect(petFormSchema.safeParse(formFor(readBack)).success).toBe(true);

    // Archive, then restore.
    expect(await toggleArchivePet(id, true)).toMatchObject({ success: true, data: { isArchived: true } });
    const archived = await row(id);
    expect(archived.isArchived).toBe(true);
    expect(archived.deletedAt).toBeInstanceOf(Date);

    expect(await toggleArchivePet(id, false)).toMatchObject({ success: true, data: { isArchived: false } });
    expect(await row(id)).toMatchObject({ isArchived: false, deletedAt: null });
  });
});

describe("an edit of an archived animal (#305, #306)", () => {
  it("leaves it archived, with its archive time to the millisecond, whatever the payload says", async () => {
    const id = await newProbe();
    expect((await toggleArchivePet(id, true)).success).toBe(true);
    // A known timestamp with milliseconds, which `Date.toString()` drops: an edit used to write it
    // back through that and truncate it to the second.
    const archivedAt = new Date("2026-11-01T10:20:30.456Z");
    await prisma.pet.update({ where: { id }, data: { deletedAt: archivedAt } });

    // What a dialog built from a pre-archive copy of the row used to submit.
    const stale = { ...form({ description: "Edited from a stale row." }), isArchived: false, deletedAt: null } as PetFormInput;
    const result = await updatePet(id, stale, undefined, { status: "Available" });

    expect(result.success, result.error).toBe(true);
    const after = await row(id);
    expect(after.description).toBe("Edited from a stale row.");
    expect(after.isArchived).toBe(true);
    expect(after.deletedAt?.toISOString()).toBe("2026-11-01T10:20:30.456Z");
  });
});

describe("a screen that was stale before the admin acted (#291)", () => {
  it("cannot undo an approval, by status change or by edit", async () => {
    const id = await newProbe();
    // The approval, as `atomicUpdateApplicationStatus` writes it.
    await prisma.pet.update({ where: { id }, data: { status: "Adopted" } });

    const byStatus = await updatePetStatus(id, "Available", { status: "Available" });
    const byEdit = await updatePet(id, form({ description: "From a pre-approval form." }), undefined, {
      status: "Available",
    });

    expect(byStatus.success).toBe(false);
    expect(byEdit.success).toBe(false);
    const after = await row(id);
    expect(after.status).toBe("Adopted");
    expect(after.description).not.toBe("From a pre-approval form.");
  });
});

describe("two admins editing one animal (#335)", () => {
  /** The animal as an admin's table read it, and what a form opened from it sends. */
  const screenCopy = async (id: string) => (await findServerPetByIdAsync(id))!;
  const openedWith = (pet: Pet) => ({ status: pet.status, updatedAt: pet.updatedAt ?? null });

  it("refuses the second edit from one starting copy, and keeps the first's field", async () => {
    const id = await newProbe();
    const shared = await screenCopy(id);

    const first = await updatePet(id, form({ description: "Typed by admin A." }), undefined, openedWith(shared));
    const second = await updatePet(id, form({ rescueStory: "Typed by admin B." }), undefined, openedWith(shared));

    expect(first.success, first.error).toBe(true);
    expect(second.success).toBe(false);
    expect(second.error).toMatch(/changed after you opened this form/);
    expect(second.current?.updatedAt).toBe(first.data!.updatedAt);
    const after = await row(id);
    expect(after.description).toBe("Typed by admin A.");
    expect(after.rescueStory).toBe(form().rescueStory);
    // The version returned is the column's, to the millisecond.
    expect(after.updatedAt.toISOString()).toBe(first.data!.updatedAt);
  });

  it("refuses an edit from a form opened before an approval, which moves the version too", async () => {
    const id = await newProbe();
    const shared = await screenCopy(id);
    // The approval, with the filter and method `atomicUpdateApplicationStatus` uses.
    const { count } = await prisma.pet.updateMany({ where: { id, status: { not: "Adopted" } }, data: { status: "Adopted" } });
    expect(count).toBe(1);

    const result = await updatePet(id, form(), undefined, openedWith(shared));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/changed after you opened this form/);
    expect((await row(id)).status).toBe("Adopted");
  });

  it("matches on the version in the write itself, not only in the check before it", async () => {
    const id = await newProbe();
    const read = await screenCopy(id);
    expect((await updatePet(id, form({ description: "Typed by admin B." }))).success).toBe(true);
    const actor = { id: "usr-probe-pets", email: "probe.pets@example.test", name: "Probe Admin", role: "ADMIN" as const, expiresAt: Date.now() + 60_000 };

    // As an edit whose read came before B's save and whose write comes after it. "No row matched"
    // is rethrown in this tier, which runs under strict persistence.
    await expect(
      updateServerPet(id, { ...read, description: "Typed by admin A." }, actor, {}, { baseline: read })
    ).rejects.toMatchObject({ code: "P2025" });

    expect((await row(id)).description).toBe("Typed by admin B.");
  });

  it("returns another admin's newer text with a status change", async () => {
    const id = await newProbe();
    expect((await updatePet(id, form({ description: "Typed by admin B." }))).success).toBe(true);

    const moved = await updatePetStatus(id, "Pending", { status: "Available" });

    expect(moved.data).toMatchObject({ status: "Pending", description: "Typed by admin B." });
    expect(moved.data!.updatedAt).toBe((await row(id)).updatedAt.toISOString());
  });

  it("accepts an admin's own next edit after a create, an edit, a status change and an archive", async () => {
    const created = await createPet(form());
    let held = created.data!;
    const id = held.id;
    const edit = async (description: string) => {
      const result = await updatePet(id, form({ status: held.status, description }), undefined, openedWith(held));
      expect(result.success, `${description}: ${result.error}`).toBe(true);
      held = result.data!;
    };

    await edit("After the create.");
    await edit("After an edit.");
    held = (await updatePetStatus(id, "Pending", { status: held.status })).data!;
    await edit("After a status change.");
    held = (await toggleArchivePet(id, true)).data!;
    await edit("After an archive.");

    expect(await row(id)).toMatchObject({ description: "After an archive.", status: "Pending", isArchived: true });
  });

  it("matches a version written by SQL with microseconds, which the column rounds away", async () => {
    const id = await newProbe();
    await prisma.$executeRawUnsafe(`UPDATE "pets" SET "updatedAt" = '2026-11-01 10:20:30.456789' WHERE "id" = $1`, id);

    const result = await updatePet(id, form({ description: "Edited after the SQL." }), undefined, openedWith(await screenCopy(id)));

    expect(result.success, result.error).toBe(true);
  });
});

describe("an archive by an id that is not stored verbatim (#292)", () => {
  it.each([
    { spelling: "padded", spell: (id: string) => ` ${id}` },
    { spelling: "upper-cased", spell: (id: string) => id.toUpperCase() },
  ])("archives nothing for a $spelling id", async ({ spell }) => {
    const id = await newProbe();

    const result = await toggleArchivePet(spell(id), true);

    expect(result).toEqual({ success: false, error: "Pet not found" });
    expect((await row(id)).isArchived).toBe(false);
  });
});

describe("a NULL element in the tags column", () => {
  // Prisma refuses the row before the mapper that would drop the element, so one such pet fails the
  // read of every pet. The form cannot write one; an import or a hand-written UPDATE can.
  it("fails the read of that pet and of the whole catalogue", async () => {
    const id = await newProbe();
    try {
      await prisma.$executeRawUnsafe(`UPDATE "pets" SET "tags" = ARRAY['Probe', NULL]::text[] WHERE "id" = $1`, id);

      await expect(findServerPetByIdAsync(id)).rejects.toThrow(/Expected a string in column 'tags/);
      await expect(getServerPetsAsync()).rejects.toThrow(/Expected a string in column 'tags/);
    } finally {
      // Left in place, the row would fail every later read in this tier.
      await prisma.$executeRawUnsafe(`UPDATE "pets" SET "tags" = ARRAY['Probe']::text[] WHERE "id" = $1`, id);
    }
    expect((await findServerPetByIdAsync(id))?.tags).toEqual(["Probe"]);
  });
});

describe("a status the enum does not know (#214)", () => {
  it("is refused by the column, so the catalogue read never meets one", async () => {
    const id = await newProbe();
    const [column] = await prisma.$queryRaw<{ udt_name: string }[]>`
      SELECT udt_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'pets' AND column_name = 'status'`;
    expect(column.udt_name).toBe("PetStatus");

    // The drift the ledger entry asked about: a lower-case spelling a text column once allowed.
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "pets" SET "status" = 'adopted' WHERE "id" = $1`, id)
    ).rejects.toThrow(/invalid input value for enum/i);

    // So the typed read, which `getServerPetsAsync` would otherwise answer from its outage
    // fallback, reads the whole catalogue (strict persistence rethrows any failure here).
    const catalogue = await getServerPetsAsync();
    expect(catalogue.find((p) => p.id === id)?.status).toBe("Available");
  });
});
