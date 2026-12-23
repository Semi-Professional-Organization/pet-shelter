import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signInAs } from "../setup/authSession";
import { getRevalidatedPaths } from "../setup/nextMocks";
import { ROLES, type Role } from "@/lib/security/permissions";
import { wireTransaction } from "./support/prismaDouble";

const db = vi.hoisted(() => ({
  volunteerApplication: { findMany: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({
  prisma: db,
  default: db,
  disconnectPrisma: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));

import { deleteVolunteerApplicationAction } from "@/actions/volunteers";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { listVolunteerApplications } from "@/lib/server/volunteerApplicationRepository";

/**
 * The coordinator's half of volunteer applications (#264): who may delete one, and that reading them
 * fails loudly. Prisma is doubled; `volunteerApplications.postgres.test.ts` runs the same queries.
 */
async function actAs(role: Role): Promise<void> {
  await signInAs(role);
  const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
  vi.mocked(findMemberAuthStateById).mockResolvedValue({
    role,
    status: "ACTIVE",
    name: "Test Member",
    email: "member@example.test",
  });
}

const redrawn = () => getRevalidatedPaths().map(({ path }) => path);
const deletions = () => getAuditLogs().filter((entry) => entry.action === "VOLUNTEER_APPLICATION_DELETED");

beforeEach(() => {
  db.volunteerApplication.findMany.mockReset().mockResolvedValue([]);
  db.volunteerApplication.delete.mockReset().mockResolvedValue({ id: "vol-1" });
  db.volunteerApplication.deleteMany.mockReset();
  db.auditLog.create.mockReset().mockResolvedValue({});
  db.$transaction.mockReset();
  wireTransaction(db);
});

describe("deleting a volunteer application", () => {
  it.each([ROLES.SUPER_ADMIN, ROLES.VOLUNTEER_COORDINATOR])("is open to %s, and the audit entry names only the id", async (role) => {
    await actAs(role);

    expect(await deleteVolunteerApplicationAction("vol-1")).toStrictEqual({ success: true });
    expect(db.volunteerApplication.delete).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ where: { id: "vol-1" } })
    );
    expect(redrawn()).toContain("/admin/volunteers");
    expect(deletions()).toHaveLength(1);
    expect(deletions()[0]).toMatchObject({ actorRole: role, entity: "VolunteerApplication", entityId: "vol-1" });
    expect(deletions()[0].details).toBeUndefined();
  });

  it.each([ROLES.STAFF, ROLES.ANIMAL_MANAGER, ROLES.CONTENT_EDITOR, ROLES.VOLUNTEER])("is refused to %s", async (role) => {
    await actAs(role);

    expect(await deleteVolunteerApplicationAction("vol-1")).toMatchObject({ success: false });
    expect(db.volunteerApplication.delete).not.toHaveBeenCalled();
  });

  it("is refused to a visitor", async () => {
    expect(await deleteVolunteerApplicationAction("vol-1")).toMatchObject({ success: false });
    expect(db.volunteerApplication.delete).not.toHaveBeenCalled();
  });

  it.each([undefined, null, "", {}, { not: "" }, ["vol-1"]])("removes nothing for the id %j", async (id) => {
    await actAs(ROLES.VOLUNTEER_COORDINATOR);

    expect(await deleteVolunteerApplicationAction(id as string)).toMatchObject({ success: false });
    expect(db.volunteerApplication.delete).not.toHaveBeenCalled();
    expect(db.volunteerApplication.deleteMany).not.toHaveBeenCalled();
  });

  it("says so when the application has already gone, and records nothing", async () => {
    await actAs(ROLES.VOLUNTEER_COORDINATOR);
    db.volunteerApplication.delete.mockRejectedValue(Object.assign(new Error("gone"), { code: "P2025" }));

    expect(await deleteVolunteerApplicationAction("vol-1")).toStrictEqual({
      success: false,
      error: "This application has already been deleted.",
    });
    expect(redrawn()).toContain("/admin/volunteers");
    expect(deletions()).toHaveLength(0);
  });

  it("does not claim a delete the database did not confirm, or quote its error", async () => {
    await actAs(ROLES.VOLUNTEER_COORDINATOR);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.volunteerApplication.delete.mockRejectedValue(new Error("row (Aisyah, 012-345 6789)"));

    const result = await deleteVolunteerApplicationAction("vol-1");

    expect(result).toMatchObject({ success: false, error: expect.stringContaining("could not confirm") });
    // `inspect`, because JSON leaves out an Error's message.
    expect(inspect([result, log.mock.calls], { depth: null })).not.toContain("Aisyah");
    expect(deletions()).toHaveLength(0);
    log.mockRestore();
  });
});

describe("listing volunteer applications", () => {
  it("rejects when the database fails, so that an outage does not read as an empty list", async () => {
    db.volunteerApplication.findMany.mockRejectedValue(new Error("connect ECONNREFUSED"));

    await expect(listVolunteerApplications()).rejects.toThrow();
  });
});
