import { describe, it, expect, beforeEach } from "vitest";
import {
  atomicUpdateApplicationStatus,
  findServerApplicationById,
  insertServerApplication,
} from "@/lib/server/applicationRepository";
import { findServerPetById } from "@/lib/server/petRepository";
import { getAuditLogs, resetAuditLogs } from "@/lib/domain/auditLog";
import { TEST_ADMIN_ACTOR } from "../setup/authSession";
import type { AdoptionApplicationRecord } from "@/types/application";

/**
 * With no database the mirror is the store, and an approval closes the other open applications
 * for the same animal: the same rule the Postgres transaction applies, by a non-empty `petId`.
 *
 * It matched on pet name as well, so two animals sharing a name shared their applicants' fate,
 * and an approved legacy application with an empty `petId` closed every other legacy application
 * (#215). The database tier of the same rule is
 * `tests/integration/approvalClosesWhatTheDatabaseClosed.test.ts`. Fails against the repository
 * as it stood on 2026-12-16.
 */
function application(id: string, overrides: Partial<AdoptionApplicationRecord>): AdoptionApplicationRecord {
  return {
    id,
    petId: "unit-milo-1",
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

const autoRejected = () =>
  getAuditLogs(1000)
    .filter((e) => e.action === "APPLICATION_AUTO_REJECTED_DUE_TO_ADOPTION")
    .map((e) => e.entityId)
    .sort();

describe("an approval with no database", () => {
  beforeEach(() => {
    resetAuditLogs();
  });

  it("closes the animal's other open applications and no one else's", async () => {
    for (const app of [
      application("unit-approve", {}),
      application("unit-sibling", {}),
      application("unit-sibling-submitted", { status: "SUBMITTED" }),
      application("unit-other-milo", { petId: "unit-milo-2" }),
      application("unit-legacy-milo", { petId: "" }),
    ]) {
      await insertServerApplication(app);
    }

    expect((await atomicUpdateApplicationStatus("unit-approve", "APPROVED", "Approved.", TEST_ADMIN_ACTOR)).success).toBe(true);

    expect(findServerApplicationById("unit-sibling")?.status).toBe("REJECTED");
    expect(findServerApplicationById("unit-sibling-submitted")?.status).toBe("REJECTED");
    expect(findServerApplicationById("unit-other-milo")?.status).toBe("UNDER_REVIEW");
    expect(findServerApplicationById("unit-legacy-milo")?.status).toBe("UNDER_REVIEW");
    expect(autoRejected()).toEqual(["unit-sibling", "unit-sibling-submitted"]);
  });

  /** #360: the closing note replaced whatever reviewers had written on each one. */
  it("adds the closing note after each closed application's own notes", async () => {
    await insertServerApplication(application("unit-approve", {}));
    await insertServerApplication(application("unit-noted", { adminReviewNotes: "Landlord agreed." }));
    await insertServerApplication(application("unit-unnoted", { adminReviewNotes: undefined }));

    await atomicUpdateApplicationStatus("unit-approve", "APPROVED", "Approved.", TEST_ADMIN_ACTOR);

    const closing = "Automatically closed: Milo was adopted by an approved applicant on ";
    expect(findServerApplicationById("unit-noted")?.adminReviewNotes).toContain(`Landlord agreed.\n\n${closing}`);
    expect(findServerApplicationById("unit-unnoted")?.adminReviewNotes?.startsWith(closing)).toBe(true);
  });

  /** #504, by the rule the transaction applies: only while the animal is still marked Adopted. */
  it("refuses a second approval for an animal it already marked adopted", async () => {
    const animal = { petId: "pet-001", petName: "Barnaby" };
    await insertServerApplication(application("unit-first", animal));
    await insertServerApplication(application("unit-second", animal));
    await atomicUpdateApplicationStatus("unit-first", "APPROVED", undefined, TEST_ADMIN_ACTOR);
    expect(findServerPetById("pet-001")?.status).toBe("Adopted");
    await atomicUpdateApplicationStatus("unit-second", "UNDER_REVIEW", undefined, TEST_ADMIN_ACTOR);

    expect(await atomicUpdateApplicationStatus("unit-second", "APPROVED", undefined, TEST_ADMIN_ACTOR)).toEqual({
      success: false,
      error: expect.stringMatching(/already has an approved application, from Applicant unit-first/),
    });
    expect(findServerApplicationById("unit-second")?.status).toBe("UNDER_REVIEW");
  });

  it("closes nothing when the approved application has no petId", async () => {
    await insertServerApplication(application("unit-legacy-approve", { petId: "" }));
    await insertServerApplication(application("unit-legacy-other", { petId: "", petName: "Luna" }));
    await insertServerApplication(application("unit-legacy-same-name", { petId: "" }));

    expect((await atomicUpdateApplicationStatus("unit-legacy-approve", "APPROVED", "Approved.", TEST_ADMIN_ACTOR)).success).toBe(true);

    expect(findServerApplicationById("unit-legacy-other")?.status).toBe("UNDER_REVIEW");
    expect(findServerApplicationById("unit-legacy-same-name")?.status).toBe("UNDER_REVIEW");
    expect(autoRejected()).toEqual([]);
  });

  /**
   * Adopting is held to the same rule as closing (round 5 of #334's review). The mirror's animal
   * lookup falls back to the name when it is given no id, so a legacy approval for "Milo" adopted
   * the catalogue's Milo, `pet-002`, while the close-out above left that animal's own open
   * applications standing: an adopted animal a reviewer could approve again. The transaction
   * adopts no animal for an application with no `petId`; with no database, neither does this.
   */
  it("adopts no animal when the approved application has no petId", async () => {
    const before = findServerPetById("pet-002");
    expect(before?.name, "the fixture this case leans on").toBe("Milo");
    await insertServerApplication(application("unit-legacy-adopts", { petId: "" }));

    expect((await atomicUpdateApplicationStatus("unit-legacy-adopts", "APPROVED", "Approved.", TEST_ADMIN_ACTOR)).success).toBe(true);

    expect(findServerPetById("pet-002")?.status).toBe(before?.status);
    expect(getAuditLogs(1000).filter((e) => e.action === "PET_STATUS_TRANSITION_ADOPTED")).toEqual([]);
  });
});
