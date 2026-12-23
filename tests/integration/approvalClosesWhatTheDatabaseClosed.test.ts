import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { TEST_ADMIN_ACTOR } from "../setup/authSession";
import type { AdoptionApplicationRecord } from "@/types/application";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

/**
 * Tier 3a — an approval closes, in the mirror and the audit log, exactly the applications its
 * transaction closed in Postgres (#215).
 *
 * The transaction rejects the animal's other open applications by `petId`, and skips that step
 * when the approved application has none. The mirror beside it matched on `petId` *or* pet name,
 * so approving for one of two animals called Milo rejected, in the mirror and the audit log, the
 * open applications for the other; and approving a legacy application with an empty `petId`
 * rejected every other legacy application, whatever animal it was for. Postgres rejected none of
 * them. Same class as #101: what the cache holds was taken for what the write did.
 *
 * Fails against `atomicUpdateApplicationStatus` as it stood on 2026-12-16.
 */
let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  const { resetAuditLogs } = await import("@/lib/domain/auditLog");
  resetAuditLogs();
});

function application(id: string, overrides: Partial<AdoptionApplicationRecord>): AdoptionApplicationRecord {
  return {
    id,
    petId: "itest-milo-1",
    petName: "Milo",
    applicantName: `Applicant ${id}`,
    email: `${id}@example.test`,
    phone: "012-3456789",
    address: "Petaling Jaya",
    housingType: "landed_terrace",
    hasFencedYard: "yes",
    currentPets: "none",
    householdExperience: "experienced",
    status: "UNDER_REVIEW",
    adminReviewNotes: "",
    createdAt: "2026-12-01",
    updatedAt: "2026-12-01",
    ...overrides,
  } as AdoptionApplicationRecord;
}

/** The approved application, the one Postgres also closes, and three it must leave open. */
const APPROVED = application("itest-approve", {});
const SIBLING = application("itest-sibling", {});
const OTHER_MILO = application("itest-other-milo", { petId: "itest-milo-2" });
const LEGACY_MILO = application("itest-legacy-milo", { petId: "" });
const LEGACY_OTHER = application("itest-legacy-other", { petId: "", petName: "Luna" });

/** Stores every application in the mirror and has the database read `target` under review. */
async function givenMirrorHolds(target: AdoptionApplicationRecord, ...apps: AdoptionApplicationRecord[]) {
  const { insertServerApplication } = await import("@/lib/server/applicationRepository");
  for (const app of apps) await insertServerApplication(app);
  double.adoptionApplication.findUnique.mockResolvedValue({
    ...target,
    petId: target.petId || null,
    status: "UNDER_REVIEW",
  });
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
}

async function approve(id: string) {
  const { atomicUpdateApplicationStatus } = await import("@/lib/server/applicationRepository");
  return atomicUpdateApplicationStatus(id, "APPROVED", "Approved.", TEST_ADMIN_ACTOR);
}

async function statusOf(id: string) {
  const { findServerApplicationById } = await import("@/lib/server/applicationRepository");
  return findServerApplicationById(id)?.status;
}

async function autoRejectedIds() {
  const { getAuditLogs } = await import("@/lib/domain/auditLog");
  return getAuditLogs(1000)
    .filter((e) => e.action === "APPLICATION_AUTO_REJECTED_DUE_TO_ADOPTION")
    .map((e) => e.entityId)
    .sort();
}

describe("an approval's cascade follows the transaction", () => {
  it("closes the sibling Postgres closed and leaves a same-named animal's applications open", async () => {
    await givenMirrorHolds(APPROVED, APPROVED, SIBLING, OTHER_MILO, LEGACY_MILO, LEGACY_OTHER);
    double.pet.updateMany.mockResolvedValue({ count: 1 });
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([SIBLING]);

    expect(await approve(APPROVED.id)).toEqual({
      success: true,
      application: expect.objectContaining({ id: APPROVED.id }),
      turnedDown: [expect.objectContaining({ id: SIBLING.id })],
    });

    // The transaction asked Postgres for this animal's open applications, by id only.
    expect(double.adoptionApplication.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          petId: APPROVED.petId,
          id: { not: APPROVED.id },
          status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
        },
      })
    );
    expect(await statusOf(SIBLING.id)).toBe("REJECTED");
    expect(await statusOf(OTHER_MILO.id)).toBe("UNDER_REVIEW");
    expect(await statusOf(LEGACY_MILO.id)).toBe("UNDER_REVIEW");
    expect(await statusOf(LEGACY_OTHER.id)).toBe("UNDER_REVIEW");
    expect(await autoRejectedIds()).toEqual([SIBLING.id]);
  });

  it("closes nothing anywhere when a legacy application with no petId is approved", async () => {
    await givenMirrorHolds(LEGACY_MILO, LEGACY_MILO, LEGACY_OTHER, SIBLING);

    expect(await approve(LEGACY_MILO.id)).toEqual({ success: true, application: expect.any(Object) });

    expect(double.adoptionApplication.updateManyAndReturn).not.toHaveBeenCalled();
    expect(await statusOf(LEGACY_OTHER.id)).toBe("UNDER_REVIEW");
    expect(await statusOf(SIBLING.id)).toBe("UNDER_REVIEW");
    expect(await autoRejectedIds()).toEqual([]);
  });

  it("audits a sibling Postgres closed even when this instance's mirror never held it", async () => {
    // A cold instance: the audit log must still say what the database did.
    await givenMirrorHolds(APPROVED, APPROVED);
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([application("itest-cold-sibling", {})]);

    expect(await approve(APPROVED.id)).toMatchObject({ success: true });

    expect(await autoRejectedIds()).toEqual(["itest-cold-sibling"]);
  });

  it("leaves a sibling open in the mirror when Postgres did not close it", async () => {
    // The sibling had already moved on in the database (another instance decided it), so the
    // transaction's filter skipped it. The mirror must not close it on its own stale copy.
    await givenMirrorHolds(APPROVED, APPROVED, SIBLING);
    double.adoptionApplication.updateManyAndReturn.mockResolvedValue([]);

    expect(await approve(APPROVED.id)).toEqual({ success: true, application: expect.any(Object) });

    expect(await statusOf(SIBLING.id)).toBe("UNDER_REVIEW");
    expect(await autoRejectedIds()).toEqual([]);
  });
});
