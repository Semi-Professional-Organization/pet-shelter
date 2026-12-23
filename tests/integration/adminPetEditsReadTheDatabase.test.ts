import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from "vitest";
import initialPets from "@/data/pets.json";
import {
  getPrismaDouble,
  holdPetRow,
  makeDbPet,
  resetPrismaDouble,
  type HeldPetRow,
  type PrismaDouble,
} from "./support/prismaDouble";
import { signInAs, signInAsAdmin, TEST_ADMIN_ACTOR } from "../setup/authSession";
import { ROLES } from "@/lib/security/permissions";
import { createPet, getPetById, toggleArchivePet, updatePet, updatePetStatus } from "@/actions/pets";
import { findServerPetById, findServerPetByIdAsync, updateServerPet } from "@/lib/server/petRepository";
import { dispatchPetPhotoUpdate } from "@/lib/domain/photoUpdateDispatch";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { petFormSchema } from "@/lib/validations/pet";
import type { Pet } from "@/types/pet";

/**
 * Tier 3a — the admin pet edit and status change start from the database, write with the stored
 * id, and report a write that wrote nothing as a failure (#210, #211).
 *
 * Both actions used to start from `findServerPetById`, this instance's mirror, which on a cold
 * instance is `src/data/pets.json`. Every column then went back to the database, so a status
 * change could put the fixture's description, gallery or QR code over another instance's newer
 * edit. And `updateServerPet` matched the mirror with the raw id, so `PET-001` wrote nothing and
 * ` pet-001` hit a swallowed P2025, while both reported success and the admin table kept its
 * optimistic row.
 *
 * Run in **non-strict** mode with `DATABASE_URL` set, production's shape: strict mode rethrows
 * before any fallback or swallow, and would pass against the broken code. The id is `pet-001`, a
 * fixture row, so the mirror really holds an older copy of it than the database does.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

/** Run deferred work at once, so the photo dispatch an edit schedules can be asserted. */
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => unknown) => void work(),
}));

vi.mock("@/lib/domain/photoUpdateDispatch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/domain/photoUpdateDispatch")>();
  return { ...actual, dispatchPetPhotoUpdate: vi.fn().mockResolvedValue(undefined) };
});

const PET_ID = "pet-001";
const fixture = initialPets.find((p) => p.id === PET_ID)!;

/**
 * The database's copy: newer than the fixture in every column a status change must not touch,
 * and every column an edit that omits it must keep (#212).
 */
const newerRow = () =>
  makeDbPet({
    id: PET_ID,
    name: fixture.name,
    status: "Available",
    // Verified on another instance; the fixture still says "estimated".
    birthDateIsEstimate: false,
    description: "Edited on another instance after this one loaded the fixture.",
    galleryImages: ["https://example.test/newer-gallery.jpg"],
    rehabStage: "Hydrotherapy",
    rehabStageMs: "Hidroterapi",
    rehabProgressPercent: 60,
    customQrUrl: "https://example.test/newer-qr.png",
  });

/**
 * A valid edit form that leaves `birthDateIsEstimate` out, so the action takes it from its
 * starting copy — one of the columns an edit carries over rather than submits.
 */
const editForm = () => ({
  name: fixture.name,
  species: "dog" as const,
  breed: "Labrador Mix",
  birthDate: "2024-06-12",
  gender: "Female" as const,
  size: "Medium" as const,
  weight: "22 kg",
  status: "Available" as const,
  adoptionFee: "Free",
  description: "Submitted by this edit.",
  rescueStory: "Submitted rescue story.",
  image: "https://example.test/row.jpg",
  tags: ["House-Trained"],
  intakeDate: "2026-06-12",
});

let double: PrismaDouble;
/** The database's one row, reset to `newerRow()` before each test. */
let held: HeldPetRow;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.stubEnv("STRICT_PERSISTENCE", "false");
  vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");
  // Matches as Postgres's `=` does: case-sensitive, and the repository trims before it asks.
  held = holdPetRow(double, newerRow());
  // A module mock, so neither `resetPrismaDouble` nor `restoreAllMocks` clears its calls.
  vi.mocked(dispatchPetPhotoUpdate).mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await signInAsAdmin();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The single `prisma.pet.update` a successful edit makes. */
function petUpdateCall() {
  expect(double.pet.update).toHaveBeenCalledTimes(1);
  return double.pet.update.mock.calls[0][0] as { where: { id: string }; data: Record<string, unknown> };
}

/** The single `prisma.pet.updateManyAndReturn` a status write makes. */
function statusWriteCall() {
  expect(double.pet.updateManyAndReturn).toHaveBeenCalledTimes(1);
  return double.pet.updateManyAndReturn.mock.calls[0][0] as {
    where: { id: string; status?: string };
    data: Record<string, unknown>;
  };
}

const CHANGED_WHILE_SAVING = "This pet was changed or removed while saving. Reload and try again.";
const CHANGED_SINCE_OPENED =
  "This animal was changed after you opened this form. Nothing was saved. Copy what you need, then close the form and open it again.";

describe("when the mirror and the database disagree", () => {
  it("is arranged so the mirror really holds the older copy", () => {
    expect(findServerPetById(PET_ID)?.description).toBe(fixture.description);
    expect(findServerPetById(PET_ID)?.customQrUrl).not.toBe("https://example.test/newer-qr.png");
  });

  // The write gained the three rehabilitation columns on purpose (#208): `newerRow()` carries
  // rehabilitation fields on an Available animal, the shape a status change used to leave, and a
  // status that is not rehabilitation clears them. Still no other column.
  it("a status change writes the status, clears rehabilitation fields, and nothing else", async () => {
    const result = await updatePetStatus(PET_ID, "Pending");

    expect(result.success, result.error).toBe(true);
    const { where, data } = statusWriteCall();
    // Conditional on the status it was read with, so a change in between matches no row.
    expect(where).toEqual({ id: PET_ID, status: "Available" });
    expect(data).toEqual({ status: "Pending", rehabStage: null, rehabStageMs: null, rehabProgressPercent: null });
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(double.petUpdate.deleteMany).not.toHaveBeenCalled();
    expect(double.medicalTimelineEvent.deleteMany).not.toHaveBeenCalled();
    // The mirror now carries the database's copy with the new status, not the fixture's.
    expect(findServerPetById(PET_ID)).toMatchObject({
      status: "Pending",
      description: "Edited on another instance after this one loaded the fixture.",
    });
    expect(findServerPetById(PET_ID)?.rehabStage).toBeUndefined();
  });

  it("an edit carries over the database's birthDateIsEstimate, not the mirror's", async () => {
    expect(findServerPetById(PET_ID)?.birthDateIsEstimate).toBe(true);

    const result = await updatePet(PET_ID, editForm());

    expect(result.success).toBe(true);
    const { where, data } = petUpdateCall();
    expect(where).toEqual({ id: PET_ID, status: "Available", updatedAt: expect.any(Date) });
    expect(data).toMatchObject({
      description: "Submitted by this edit.",
      birthDateIsEstimate: false,
    });
  });
});

describe("an edit that omits a key the form usually sends (#212)", () => {
  it("keeps the stored gallery, QR, archive state and featured flag", async () => {
    // Changed on purpose (#306): the edit no longer writes the archive pair at all, so the stored
    // pair is kept by the database rather than written back from the edit's copy.
    const archivedAt = new Date("2026-10-01T00:00:00.000Z");
    double.pet.findUnique.mockResolvedValue({
      ...newerRow(),
      featured: true,
      isArchived: true,
      deletedAt: archivedAt,
      vaccinated: false,
      energyLevel: "High",
    });
    // `editForm()` carries none of galleryImages, customQrUrl, isArchived, featured, the
    // medical or compatibility flags, or energyLevel.
    const form = editForm();
    for (const key of ["galleryImages", "customQrUrl", "isArchived", "featured", "vaccinated", "energyLevel"]) {
      expect(form).not.toHaveProperty(key);
    }

    const result = await updatePet(PET_ID, form);

    expect(result.success).toBe(true);
    const { data } = petUpdateCall();
    expect(data).not.toHaveProperty("isArchived");
    expect(data).not.toHaveProperty("deletedAt");
    expect(data).toMatchObject({
      galleryImages: ["https://example.test/newer-gallery.jpg"],
      customQrUrl: "https://example.test/newer-qr.png",
      featured: true,
      vaccinated: false,
      energyLevel: "High",
      description: "Submitted by this edit.",
    });
    expect(result.data).toMatchObject({
      galleryImages: ["https://example.test/newer-gallery.jpg"],
      customQrUrl: "https://example.test/newer-qr.png",
      isArchived: true,
      featured: true,
    });
    // The stored archive time in what is returned: not cleared, and not replaced by another
    // moment. Nothing writes it, so its milliseconds survive; `pets.postgres.test.ts` pins that
    // against a real column.
    expect(new Date(result.data!.deletedAt!).toISOString()).toBe(new Date(archivedAt).toISOString());
  });

  it("clears the gallery and QR when the edit submits them empty", async () => {
    const result = await updatePet(PET_ID, { ...editForm(), galleryImages: [], customQrUrl: "" });

    expect(result.success).toBe(true);
    expect(petUpdateCall().data).toMatchObject({ galleryImages: [], customQrUrl: null });
    expect(result.data).toMatchObject({ galleryImages: [], customQrUrl: null });
  });

  it("still refuses rehabilitation fields on a pet that is not under care", async () => {
    const result = await updatePet(PET_ID, { ...editForm(), rehabStage: "Hydrotherapy" });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/only allowed while the pet status/);
    expect(double.pet.update).not.toHaveBeenCalled();
  });
});

describe("an id that is not the stored id verbatim", () => {
  it.each([
    ["miscased", "PET-001"],
    ["padded", " pet-001"],
  ])("refuses a status change for a %s id and writes nothing", async (_kind, id) => {
    const result = await updatePetStatus(id, "Pending");

    expect(result).toEqual({ success: false, error: "Pet not found" });
    expect(double.pet.updateManyAndReturn).not.toHaveBeenCalled();
    expect(double.pet.update).not.toHaveBeenCalled();
  });

  it.each([
    ["miscased", "PET-001"],
    ["padded", " pet-001"],
  ])("refuses an edit for a %s id and writes nothing", async (_kind, id) => {
    const result = await updatePet(id, editForm());

    expect(result).toEqual({ success: false, error: "Pet not found" });
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(double.$transaction).not.toHaveBeenCalled();
  });
});

describe("a write that writes nothing", () => {
  it("refuses an edit when the status changed after it was read, and writes nothing", async () => {
    // Read as Available; by the write an approval has set Adopted. `update` with
    // `status = 'Available'` in its filter matches no row and Prisma raises P2025, which the
    // double reproduces; the batch transaction rolls the history deletes back with it.
    const statusAtWriteTime = "Adopted";
    double.pet.update.mockImplementation(async (args: { where: { status?: string } }) => {
      if (args.where.status !== undefined && args.where.status !== statusAtWriteTime) {
        throw Object.assign(new Error("Record to update not found."), { code: "P2025" });
      }
      return {};
    });

    const result = await updatePet(PET_ID, { ...editForm(), status: "Pending" as const });

    expect(result).toMatchObject({ success: false, error: CHANGED_SINCE_OPENED });
    expect(petUpdateCall().where).toMatchObject({ id: PET_ID, status: "Available" });
    expect(double.auditLog.create).not.toHaveBeenCalled();
    // The row may still exist, so the mirror keeps the copy as read, without the refused edit.
    expect(findServerPetById(PET_ID)).toMatchObject({
      status: "Available",
      description: "Edited on another instance after this one loaded the fixture.",
    });
  });

  it("refuses a status change when the status changed after it was read, and keeps the mirror", async () => {
    // Read as Available; by the write an approval has set Adopted, so `status = 'Available'`
    // matches no row and none comes back.
    double.pet.updateManyAndReturn.mockResolvedValue([]);

    const result = await updatePetStatus(PET_ID, "Pending");

    // The row as it stands comes back, so the table's next write starts from it.
    expect(result).toMatchObject({ success: false, error: CHANGED_WHILE_SAVING, current: { id: PET_ID } });
    expect(statusWriteCall().where).toEqual({ id: PET_ID, status: "Available" });
    expect(double.auditLog.create).not.toHaveBeenCalled();
    // The row still exists, so its mirror copy (the database's, as read) is not dropped, and not
    // given the status that was refused.
    expect(findServerPetById(PET_ID)?.status).toBe("Available");
  });

  it("writes a status move out of a stored status the enum does not know, matching on id", async () => {
    // `fromDbPetStatus` passes an unrecognised value through, and the state machine lets staff
    // move it to a canonical one. That used to throw inside the write's `try`, where the outage
    // swallow turned it into a success that wrote nothing.
    holdPetRow(double, { ...newerRow(), status: "Rehab" });

    const result = await updatePetStatus(PET_ID, "Available");

    expect(result.success, result.error).toBe(true);
    expect(statusWriteCall()).toEqual({
      where: { id: PET_ID },
      data: { status: "Available", rehabStage: null, rehabStageMs: null, rehabProgressPercent: null },
    });
  });
});

describe("updateServerPet", () => {
  it("refuses an id that is not the baseline's stored id, and writes nothing", async () => {
    const pet = (await findServerPetByIdAsync(PET_ID))!;

    const edited = { ...pet, description: "Edited through a padded id." };

    await expect(
      updateServerPet(` ${PET_ID}`, edited, TEST_ADMIN_ACTOR, { updates: true }, { baseline: pet })
    ).rejects.toThrow(/is not the stored id/);
    expect(double.petUpdate.deleteMany).not.toHaveBeenCalled();
    expect(double.pet.update).not.toHaveBeenCalled();
  });

  it("reports only what a status write wrote, not the rest of the caller's object", async () => {
    const pet = (await findServerPetByIdAsync(PET_ID))!;

    const stored = await updateServerPet(
      PET_ID,
      { ...pet, status: "Pending", description: "Never written by a status change." },
      TEST_ADMIN_ACTOR,
      {},
      { baseline: pet, columns: "status" }
    );

    expect(stored).toMatchObject({ status: "Pending", description: pet.description });
    expect(findServerPetById(PET_ID)?.description).toBe(pet.description);
  });

  it("audits only what it wrote and returns the stored row, while the mirror keeps its own copy", async () => {
    const pet = (await findServerPetByIdAsync(PET_ID))!;
    // Another write on this instance, after `pet` was read: the mirror's description now differs
    // from the baseline's. (The reverse, a mirror older than the baseline, is the same mismatch.)
    const newer = { ...pet, description: "Newer, from this instance." };
    await updateServerPet(PET_ID, newer, TEST_ADMIN_ACTOR, {}, { baseline: pet });

    const statusOnly = { baseline: pet, columns: "status" as const };
    const stored = await updateServerPet(PET_ID, { ...pet, status: "Pending" }, TEST_ADMIN_ACTOR, {}, statusOnly);

    // The row as stored, which holds the newer write (#335).
    expect(stored).toMatchObject({ status: "Pending", description: "Newer, from this instance." });
    // The permanent audit row records only the change this write made: the status, and since #208
    // the rehabilitation fields `newerRow()` carries on an animal that is not under care, which a
    // status that is not rehabilitation clears.
    const { before, after } = getAuditLogs(1)[0].details as Record<string, Record<string, unknown>>;
    const changed = Object.keys(after).filter(
      (key) => JSON.stringify(after[key]) !== JSON.stringify(before[key])
    );
    expect(changed.sort()).toEqual(["rehabProgressPercent", "rehabStage", "rehabStageMs", "status"]);
    // The mirror is not reverted to the baseline's description.
    expect(findServerPetById(PET_ID)).toMatchObject({
      status: "Pending",
      description: "Newer, from this instance.",
    });
  });

  it("refuses a status-only write that would also replace history", async () => {
    const pet = (await findServerPetByIdAsync(PET_ID))!;
    await expect(
      updateServerPet(PET_ID, pet, TEST_ADMIN_ACTOR, { updates: true }, { baseline: pet, columns: "status" })
    ).rejects.toThrow(/status-only write cannot replace history/);
    expect(double.pet.updateManyAndReturn).not.toHaveBeenCalled();
  });
});

describe("when the database cannot be read", () => {
  it("refuses both actions rather than starting from the mirror", async () => {
    double.pet.findUnique.mockRejectedValue(new Error("connection refused"));

    const status = await updatePetStatus(PET_ID, "Pending");
    const edit = await updatePet(PET_ID, editForm());

    expect(status.success).toBe(false);
    expect(status.error).toMatch(/Could not read pet/);
    expect(edit.success).toBe(false);
    expect(edit.error).toMatch(/Could not read pet/);
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(double.pet.updateManyAndReturn).not.toHaveBeenCalled();
    expect(findServerPetById(PET_ID)?.status).toBe("Available");
  });
});

describe("a fault in mapping the row that was read", () => {
  it("falls back to the mirror only for a caller that accepts it, and the profile does not", async () => {
    double.pet.findUnique.mockResolvedValue({ ...newerRow(), medicalTimeline: [null] });

    expect((await findServerPetByIdAsync(PET_ID))?.description).toBe(fixture.description);
    // Next.js saves the profile page, so it fails rather than save the older copy (#203).
    await expect(getPetById(PET_ID)).rejects.toThrow();
  });

  it("surfaces as itself on a write path, not as a database outage", async () => {
    // A row the query returned but the mapper cannot read: not an outage, so not reported as one.
    double.pet.findUnique.mockResolvedValue({ ...newerRow(), medicalTimeline: [null] });

    const result = await updatePetStatus(PET_ID, "Pending");

    expect(result.success).toBe(false);
    expect(result.error).not.toMatch(/Could not read pet/);
    expect(double.pet.updateManyAndReturn).not.toHaveBeenCalled();
  });
});

describe("photo notifications", () => {
  it("diffs the submitted gallery against the database's, not the mirror's", async () => {
    const dbPhoto = "https://example.test/newer-gallery.jpg";
    const added = "https://example.test/added-by-this-edit.jpg";
    // The mirror (the fixture) has never seen `dbPhoto`, so diffing against it would mail
    // supporters about a photo another instance already announced.
    expect(findServerPetById(PET_ID)?.galleryImages).not.toContain(dbPhoto);

    const result = await updatePet(
      PET_ID,
      { ...editForm(), galleryImages: [dbPhoto, added] },
      { notifySponsors: true }
    );

    expect(result.success).toBe(true);
    expect(dispatchPetPhotoUpdate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(dispatchPetPhotoUpdate).mock.calls[0][0].newImageUrls).toEqual([added]);
  });

  // MANAGE_PETS saves the pet; emailing sponsors needs SEND_SHELTER_EMAIL as well (#274). The
  // form does not offer an Animal Manager the option, so this is a direct call to the action.
  // An overlong note is one the action refuses from a member who can send.
  it.each([
    ["a valid note", "Barnaby finally mastered the stairs!"],
    ["a note too long to send", "x".repeat(281)],
  ])("saves an Animal Manager's new photos and emails nobody, given %s", async (_, caption) => {
    await signInAs(ROLES.ANIMAL_MANAGER);
    const galleryImages = ["https://example.test/newer-gallery.jpg", "https://example.test/added.jpg"];

    const result = await updatePet(
      PET_ID,
      { ...editForm(), galleryImages },
      { notifySponsors: true, caption }
    );

    expect(result).toMatchObject({ success: true, data: { galleryImages } });
    expect(petUpdateCall().data.galleryImages).toEqual(galleryImages);
    expect(dispatchPetPhotoUpdate).not.toHaveBeenCalled();
  });

  it("still refuses a note too long to send from a member who can send it", async () => {
    const result = await updatePet(
      PET_ID,
      { ...editForm(), galleryImages: ["https://example.test/added.jpg"] },
      { notifySponsors: true, caption: "x".repeat(281) }
    );

    expect(result.success).toBe(false);
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(dispatchPetPhotoUpdate).not.toHaveBeenCalled();
  });
});

describe("a screen that was already stale when the admin acted (#291)", () => {
  /** The row after an approval, as every other instance and the database now hold it. */
  const adopted = () => ({ ...newerRow(), status: "Adopted" as const, rehabStage: null, rehabStageMs: null, rehabProgressPercent: null });

  it("refuses a status change from a table that still showed Available, and writes nothing", async () => {
    holdPetRow(double, adopted());

    const result = await updatePetStatus(PET_ID, "Available", { status: "Available" });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/changed to Adopted since your screen loaded it/);
    expect(double.pet.updateManyAndReturn).not.toHaveBeenCalled();
    expect(getAuditLogs(5).filter((e) => e.action === "PET_UPDATED")).toEqual([]);
  });

  it("refuses an edit from a form opened before the approval, and writes nothing", async () => {
    holdPetRow(double, adopted());

    const result = await updatePet(PET_ID, editForm(), undefined, { status: "Available" });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/changed to Adopted/);
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(double.$transaction).not.toHaveBeenCalled();
  });

  it("accepts a screen that showed the stored status, the legacy spelling included", async () => {
    holdPetRow(double, { ...newerRow(), status: "In_Rehabilitation" });

    const result = await updatePetStatus(PET_ID, "Available", { status: "Rehabilitation" });

    expect(result.success, result.error).toBe(true);
    expect(statusWriteCall().where).toEqual({ id: PET_ID, status: "In_Rehabilitation" });
  });
});

describe("a status change out of rehabilitation (#208)", () => {
  it("clears the rehabilitation fields in the write and the mirror, and the pet then passes the form", async () => {
    holdPetRow(double, { ...newerRow(), status: "In_Rehabilitation" });

    const result = await updatePetStatus(PET_ID, "Available", { status: "In Rehabilitation" });

    expect(result.success, result.error).toBe(true);
    expect(statusWriteCall().data).toEqual({ status: "Available", rehabStage: null, rehabStageMs: null, rehabProgressPercent: null });
    const mirrored = findServerPetById(PET_ID)!;
    expect(mirrored).toMatchObject({ status: "Available" });
    expect(mirrored.rehabStage).toBeUndefined();
    expect(mirrored.rehabProgressPercent).toBeUndefined();
    const form = {
      ...editForm(),
      status: mirrored.status,
      rehabStage: mirrored.rehabStage,
      rehabStageMs: mirrored.rehabStageMs,
      rehabProgressPercent: mirrored.rehabProgressPercent,
    };
    expect(petFormSchema.safeParse(form).success).toBe(true);
  });

  it("leaves the rehabilitation columns alone on a move into rehabilitation", async () => {
    const result = await updatePetStatus(PET_ID, "In Rehabilitation", { status: "Available" });

    expect(result.success, result.error).toBe(true);
    expect(statusWriteCall().data).toEqual({ status: "In_Rehabilitation" });
  });
});

describe("an edit from a stale row of an archived animal (#306, #305)", () => {
  const archivedAt = new Date("2026-11-01T10:20:30.456Z");

  it("leaves the animal archived whatever archive state the payload carries", async () => {
    holdPetRow(double, { ...newerRow(), isArchived: true, deletedAt: archivedAt });
    // What a dialog built from a pre-archive copy of the row used to submit, and what an untrusted
    // caller can still send: a consistent "not archived" pair, then a lone flag, then a bad date.
    for (const pair of [{ isArchived: false, deletedAt: null }, { isArchived: false }, { deletedAt: "not a date" }]) {
      double.pet.update.mockClear();
      const result = await updatePet(PET_ID, { ...editForm(), ...pair } as ReturnType<typeof editForm>);

      expect(result.success, JSON.stringify(pair)).toBe(true);
      const { data } = petUpdateCall();
      expect(data).not.toHaveProperty("isArchived");
      expect(data).not.toHaveProperty("deletedAt");
      expect(result.data?.isArchived).toBe(true);
    }
  });
});

describe("two admins editing one animal (#335)", () => {
  /** The animal as an admin's table shows it: the server's copy, read when their page loaded. */
  const screenCopy = async () => (await findServerPetByIdAsync(PET_ID))!;

  /** What the edit form sends to say which copy it was opened from. */
  const openedWith = (pet: Pet) => ({ status: pet.status, updatedAt: pet.updatedAt ?? null });

  it("refuses the second edit from one starting copy, and keeps the first's field", async () => {
    const shared = await screenCopy();

    const first = await updatePet(PET_ID, { ...editForm(), description: "Typed by A." }, undefined, openedWith(shared));
    const second = await updatePet(PET_ID, { ...editForm(), rescueStory: "Typed by B." }, undefined, openedWith(shared));

    expect(first.success, first.error).toBe(true);
    expect(second).toMatchObject({ success: false, error: CHANGED_SINCE_OPENED });
    expect(held.read()).toMatchObject({ description: "Typed by A.", rescueStory: "Submitted rescue story." });
    // The refusal carries the stored animal, so B's row and next form start from A's edit.
    expect(second.current).toMatchObject({ description: "Typed by A.", updatedAt: first.data!.updatedAt });
  });

  it("refuses an edit from a form opened before an approval, naming the version and not the status", async () => {
    const shared = await screenCopy();
    held.write({ status: "Adopted" });

    const result = await updatePet(PET_ID, editForm(), undefined, openedWith(shared));

    expect(result).toMatchObject({ success: false, error: CHANGED_SINCE_OPENED, current: { status: "Adopted" } });
    expect(held.read().status).toBe("Adopted");
  });

  // An email about photos goes out only from the save that adds them, so a save that stored them and
  // dropped the email could not be put right later (#384).
  it.each([
    ["archived", false],
    ["restored", true],
  ])("refuses new photos and their email from a form opened before the animal was %s", async (_, wasArchived) => {
    const state = (isArchived: boolean) => ({ isArchived, deletedAt: isArchived ? new Date("2026-11-01T10:20:30.456Z") : null });
    held.write(state(wasArchived));
    const shared = await screenCopy();
    held.write(state(!wasArchived));

    const result = await updatePet(
      PET_ID,
      { ...editForm(), galleryImages: [...(shared.galleryImages ?? []), "https://example.test/added.jpg"] },
      { notifySponsors: true },
      openedWith(shared)
    );

    expect(result).toMatchObject({ success: false, error: CHANGED_SINCE_OPENED, current: { isArchived: !wasArchived } });
    expect(double.pet.update).not.toHaveBeenCalled();
    expect(dispatchPetPhotoUpdate).not.toHaveBeenCalled();
  });

  it("gives a status change's row another admin's newer text, so the next edit does not erase it", async () => {
    await screenCopy();
    // B saves on another instance. A's row, loaded before that, still holds the old text.
    held.write({ description: "Typed by B." });

    const moved = await updatePetStatus(PET_ID, "Pending", { status: "Available" });

    // The new version beside the old text would let A's next edit put the old text back.
    expect(moved.data).toMatchObject({ status: "Pending", description: "Typed by B." });
    expect(moved.data!.updatedAt).toBe(new Date(held.read().updatedAt!).toISOString());
  });

  it("reports the row a write landed on even when it changed after this write's own read", async () => {
    const pet = await screenCopy();
    held.write({ description: "Typed by B, between the read and the write." });

    const stored = await updateServerPet(PET_ID, { ...pet, status: "Pending" }, TEST_ADMIN_ACTOR, {}, {
      baseline: pet,
      columns: "status",
    });

    expect(stored).toMatchObject({ status: "Pending", description: "Typed by B, between the read and the write." });
    // The permanent audit row still claims only what this write changed, and no version.
    const { before, after } = getAuditLogs(1)[0].details as Record<string, Record<string, unknown>>;
    expect(after.description).toBe(before.description);
    expect(before).not.toHaveProperty("updatedAt");
    expect(after).not.toHaveProperty("updatedAt");
  });

  /** B saves right after the next read, so the write that follows meets a row changed since. */
  const saveAfterTheNextRead = () =>
    double.pet.findUnique.mockImplementationOnce(async () => {
      const read = { ...held.read() };
      held.write({ description: "Typed by B, between the read and the write." });
      return read;
    });

  it("returns the row an archive landed on, another admin's newer text included", async () => {
    saveAfterTheNextRead();

    const archived = await toggleArchivePet(PET_ID, true);

    expect(archived.data).toMatchObject({
      isArchived: true,
      description: "Typed by B, between the read and the write.",
      updatedAt: new Date(held.read().updatedAt!).toISOString(),
    });
  });

  it("refuses an edit when anything was saved between its read and its write", async () => {
    const shared = await screenCopy();
    saveAfterTheNextRead();

    const result = await updatePet(PET_ID, editForm(), undefined, openedWith(shared));

    // The same answer as a check that saw it: the text is kept, and the next form is current.
    expect(result).toMatchObject({
      success: false,
      error: CHANGED_SINCE_OPENED,
      current: { description: "Typed by B, between the read and the write." },
    });
    expect(held.read().description).toBe("Typed by B, between the read and the write.");
  });

  it("says an animal deleted while its edit was saving is not found", async () => {
    const shared = await screenCopy();
    double.pet.update.mockRejectedValue(Object.assign(new Error("Record to update not found."), { code: "P2025" }));
    double.pet.findUnique.mockResolvedValueOnce(held.read()).mockResolvedValueOnce(null);

    const result = await updatePet(PET_ID, editForm(), undefined, openedWith(shared));

    expect(result).toEqual({ success: false, error: "Pet not found" });
  });

  it("accepts an admin's own next edit after an edit, a status change, an archive and a restore", async () => {
    let row = await screenCopy();
    const edit = async (description: string) => {
      const result = await updatePet(PET_ID, { ...editForm(), status: row.status, description }, undefined, openedWith(row));
      expect(result.success, `${description}: ${result.error}`).toBe(true);
      return result.data!;
    };

    row = await edit("Saved first.");
    row = await edit("After an edit.");
    row = (await updatePetStatus(PET_ID, "Pending", { status: row.status })).data!;
    row = await edit("After a status change.");
    row = (await toggleArchivePet(PET_ID, true)).data!;
    expect(row.isArchived).toBe(true);
    row = await edit("After an archive.");
    row = (await toggleArchivePet(PET_ID, false)).data!;
    row = await edit("After a restore.");

    expect(held.read()).toMatchObject({ description: "After a restore.", status: "Pending", isArchived: false });
  });

  it("returns a new animal with its version, so its first edit is accepted", async () => {
    const stored = new Date("2026-12-02T09:00:00.123Z");
    double.pet.create.mockImplementation(async ({ data }: { data: object }) => ({ ...data, updatedAt: stored }));

    const created = await createPet(editForm());

    expect(created.data?.updatedAt).toBe("2026-12-02T09:00:00.123Z");
  });

  // A page open during the deploy sends no `updatedAt` key. A page that showed the bundled animals
  // in an outage had no version to send, and says so with `null`.
  it("does not check a caller that sends no version, and refuses one that had none", async () => {
    const without = await updatePet(PET_ID, editForm(), undefined, { status: "Available" });
    const hadNone = await updatePet(PET_ID, editForm(), undefined, { status: "Available", updatedAt: null });

    expect(without.success, without.error).toBe(true);
    expect(hadNone).toMatchObject({ success: false, error: CHANGED_SINCE_OPENED });
  });

  it("returns the stored animal with a refused stale status change", async () => {
    held.write({ status: "Adopted", description: "Typed by B." });

    const result = await updatePetStatus(PET_ID, "Available", { status: "Available" });

    expect(result).toMatchObject({ success: false, current: { status: "Adopted", description: "Typed by B." } });
  });
});
