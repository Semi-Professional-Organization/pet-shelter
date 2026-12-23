import { describe, it, expect, beforeEach, beforeAll, vi } from "vitest";
import { inspect } from "node:util";
import { getPrismaDouble, holdPetRow, makeDbPet, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";

/**
 * Tier 3a — the audit trail's fire-and-forget write, under `STRICT_PERSISTENCE=true`.
 *
 * `recordAuditLog` is synchronous by design: a privileged mutation must not wait
 * on its audit row. Its Prisma write is therefore a floating promise, and a
 * floating promise that rethrows would raise an unhandled rejection and tear
 * down the process rather than fail a test. `flushAuditLogWrites()` is the seam
 * that converts a swallowed failure into an observable one, and this file is
 * what proves that seam works — without it, "the audit log is written" is a
 * claim no assertion in the codebase can reach.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

let prismaDouble: PrismaDouble;

beforeAll(async () => {
  prismaDouble = await getPrismaDouble();
});

const ENTRY = {
  actorId: "usr-admin-01",
  actorEmail: "admin@hopeforstrays.org",
  actorRole: "ADMIN",
  action: "PET_ARCHIVED",
  entity: "Pet",
  entityId: "itest-pet-1",
  details: { petName: "Bella", isArchived: true },
};

beforeEach(() => {
  resetPrismaDouble(prismaDouble);
});

describe("audit log write flushing", () => {
  it("runs with the fallback disabled", async () => {
    const { isStrictPersistence } = await import("@/lib/persistenceMode");

    expect(isStrictPersistence()).toBe(true);
  });

  describe("the happy path", () => {
    it("persists the actor, the action and the target", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

      recordAuditLog(ENTRY);
      await flushAuditLogWrites();

      expect(prismaDouble.auditLog.create).toHaveBeenCalledTimes(1);
      // The column names differ from the domain field names
      // (`entity` -> `targetEntity`), so this pins the mapping, not just the call.
      expect(prismaDouble.auditLog.create.mock.calls[0][0].data).toMatchObject({
        actorId: ENTRY.actorId,
        actorEmail: ENTRY.actorEmail,
        actorRole: ENTRY.actorRole,
        action: "PET_ARCHIVED",
        targetEntity: "Pet",
        targetId: "itest-pet-1",
      });
    });

    it("hands over the details without the characters a jsonb column refuses", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
      const nul = String.fromCharCode(0);
      const halfEmoji = String.fromCharCode(0xd83d);

      recordAuditLog({
        ...ENTRY,
        details: { notes: `Good${nul} yard`, visits: [{ location: `Gate${halfEmoji}` }], count: 2, none: null, whole: "🐶" },
      });
      await flushAuditLogWrites();

      const { details, metadata } = prismaDouble.auditLog.create.mock.calls[0][0].data;
      const cleaned = { notes: "Good yard", visits: [{ location: "Gate" }], count: 2, none: null, whole: "🐶" };
      expect(metadata).toEqual(cleaned);
      expect(JSON.parse(details)).toEqual(cleaned);
    });

    it("returns the entry synchronously, before the write settles", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
      let settle!: () => void;
      prismaDouble.auditLog.create.mockReturnValue(
        new Promise<void>((resolve) => {
          settle = resolve;
        })
      );

      const entry = recordAuditLog(ENTRY);

      // The whole reason the write floats: the mutation that triggered it must
      // not block on the audit row.
      expect(entry.id).toMatch(/^audit-/);
      expect(entry.createdAt).toBeTruthy();

      settle();
      await flushAuditLogWrites();
    });

    it("drains every write issued, not just the last", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

      recordAuditLog({ ...ENTRY, entityId: "itest-pet-1" });
      recordAuditLog({ ...ENTRY, entityId: "itest-pet-2" });
      recordAuditLog({ ...ENTRY, entityId: "itest-pet-3" });
      await flushAuditLogWrites();

      expect(prismaDouble.auditLog.create).toHaveBeenCalledTimes(3);
    });

    it("resolves when nothing has been logged", async () => {
      const { flushAuditLogWrites } = await import("@/lib/domain/auditLog");

      await expect(flushAuditLogWrites()).resolves.toBeUndefined();
    });
  });

  describe("when the write fails under strict persistence", () => {
    beforeEach(() => {
      prismaDouble.auditLog.create.mockRejectedValue(new Error("audit_logs table is missing"));
    });

    it("does not throw at the call site", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

      // A privileged mutation must still complete. Throwing here would make a
      // broken audit table roll back the pet archive that triggered it.
      expect(() => recordAuditLog(ENTRY)).not.toThrow();

      await flushAuditLogWrites().catch(() => undefined);
    });

    it("surfaces the failure at the flush instead", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");

      recordAuditLog(ENTRY);

      await expect(flushAuditLogWrites()).rejects.toThrow(/audit_logs table is missing/);
    });

    it("logs it as well, since most callers never flush", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
        recordAuditLog(ENTRY);
        await flushAuditLogWrites().catch(() => undefined);

        expect(logged).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining("[Audit]"),
          expect.objectContaining({ action: "PET_ARCHIVED" })
        );
      } finally {
        logged.mockRestore();
      }
    });

    it("keeps the in-memory trail readable even though the row was lost", async () => {
      const { recordAuditLog, flushAuditLogWrites, getAuditLogs } = await import(
        "@/lib/domain/auditLog"
      );

      recordAuditLog(ENTRY);
      await flushAuditLogWrites().catch(() => undefined);

      // The fallback is what keeps `/admin/audit` populated during an outage.
      expect(getAuditLogs(10)[0]).toMatchObject({ action: "PET_ARCHIVED", entityId: "itest-pet-1" });
    });

    it("clears the recorded failure so the next flush is not a false alarm", async () => {
      const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
      recordAuditLog(ENTRY);
      await expect(flushAuditLogWrites()).rejects.toThrow();

      prismaDouble.auditLog.create.mockResolvedValue({});
      recordAuditLog(ENTRY);

      // A sticky error would make every later assertion in a suite fail with a
      // failure that belongs to an earlier test.
      await expect(flushAuditLogWrites()).resolves.toBeUndefined();
    });
  });

  /**
   * The failure used to be reported in development only, so in production an entry was lost without
   * a trace (#369). The log names the entry but never its contents: details hold applicants'
   * personal data, and a Prisma or Postgres message can print the row it refused.
   */
  describe("when the write fails outside strict persistence", () => {
    const PERSONAL = "880101-14-5678";
    const PERSONAL_ENTRY = {
      ...ENTRY,
      action: "APPLICATION_STATUS_REJECTED",
      entity: "AdoptionApplication",
      entityId: `app-${PERSONAL}`,
      actorEmail: `${PERSONAL}@example.test`,
      details: { applicantMessage: PERSONAL },
    };

    async function loggedFor(
      failure: unknown,
      environment: "production" | "development",
      database = "postgresql://double.invalid/never-dialled"
    ) {
      vi.stubEnv("STRICT_PERSISTENCE", "false");
      vi.stubEnv("DATABASE_URL", database);
      vi.stubEnv("NODE_ENV", environment);
      prismaDouble.auditLog.create.mockRejectedValue(failure);
      const logged = (["error", "warn"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => {})
      );
      try {
        const { recordAuditLog, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
        recordAuditLog(PERSONAL_ENTRY);
        await flushAuditLogWrites();
        return logged.flatMap((spy) => spy.mock.calls);
      } finally {
        for (const spy of logged) spy.mockRestore();
      }
    }

    const prismaValidation = () =>
      Object.assign(new Error(`Invalid create() invocation: { details: "${PERSONAL}" }`), {
        name: "PrismaClientValidationError",
      });
    const refusedRow = () =>
      Object.assign(new Error(`Failing row contains (${PERSONAL}).`), {
        code: "P2039",
        meta: {
          modelName: "AuditLog",
          driverAdapterError: { cause: { originalCode: "22P05", originalMessage: PERSONAL } },
        },
      });
    const unwrappedAdapterError = () =>
      Object.assign(new Error(PERSONAL), {
        name: "DriverAdapterError",
        cause: { originalCode: "53300", originalMessage: PERSONAL },
      });
    const rawDriverError = () =>
      Object.assign(new Error(`Token "${PERSONAL}" is invalid.`), { code: "22P02", detail: PERSONAL });

    it.each([
      ["a Prisma validation error", prismaValidation, { name: "PrismaClientValidationError" }],
      ["a row Postgres refused", refusedRow, { code: "P2039", sqlState: "22P05" }],
      ["an adapter error that arrived unwrapped", unwrappedAdapterError, { sqlState: "53300" }],
      ["an error of any other shape", rawDriverError, { code: "22P02" }],
      [
        "a connection that could not be had in time",
        () => new Error("timeout exceeded when trying to connect"),
        { reason: "timeout exceeded when trying to connect" },
      ],
      ["something that is not an error", () => PERSONAL, { name: "string" }],
    ])("logs %s in production, without the entry's contents", async (_label, failure, identified) => {
      const calls = await loggedFor(failure(), "production");

      expect(calls).toEqual([
        [
          expect.stringContaining("[Audit]"),
          expect.objectContaining({
            action: "APPLICATION_STATUS_REJECTED",
            entity: "AdoptionApplication",
            failure: expect.objectContaining(identified),
          }),
        ],
      ]);
      expect(inspect(calls, { depth: 10 })).not.toContain(PERSONAL);
    });

    it("logs nothing with no database configured, where memory is the store", async () => {
      expect(await loggedFor(prismaValidation(), "production", "")).toEqual([]);
    });

    it("keeps the contents out of the development log too", async () => {
      const calls = await loggedFor(prismaValidation(), "development");

      expect(calls).toHaveLength(1);
      expect(inspect(calls, { depth: 10 })).not.toContain(PERSONAL);
    });
  });

  describe("as a privileged mutation actually uses it", () => {
    it("records an actor for an archive, and the flush proves the row was written", async () => {
      const { resetAuditLogs, flushAuditLogWrites } = await import("@/lib/domain/auditLog");
      const { archiveServerPet, findServerPetById } = await import("@/lib/server/petRepository");
      resetAuditLogs();
      holdPetRow(prismaDouble, makeDbPet({ id: "pet-001" }));

      // `pet-001` is a committed fixture, so the mirror holds the baseline the
      // action would have read, without needing a database.
      await archiveServerPet(findServerPetById("pet-001")!, true, {
        id: "usr-admin-01",
        email: "admin@hopeforstrays.org",
        name: "Dr. Sarah Tan",
        role: "ADMIN",
        expiresAt: Date.now() + 60_000,
      });
      await flushAuditLogWrites();

      const written = prismaDouble.auditLog.create.mock.calls.map((call) => call[0].data);
      expect(written).toContainEqual(
        expect.objectContaining({
          action: "PET_ARCHIVED",
          targetEntity: "Pet",
          targetId: "pet-001",
          actorId: "usr-admin-01",
        })
      );
    });

    it("fails the flush when that mutation's audit row cannot be stored", async () => {
      const { flushAuditLogWrites } = await import("@/lib/domain/auditLog");
      const { archiveServerPet, findServerPetById } = await import("@/lib/server/petRepository");
      prismaDouble.auditLog.create.mockRejectedValue(new Error("audit insert refused"));
      holdPetRow(prismaDouble, makeDbPet({ id: "pet-002" }));

      await archiveServerPet(findServerPetById("pet-002")!, true, {
        id: "usr-admin-01",
        email: "admin@hopeforstrays.org",
        name: "Dr. Sarah Tan",
        role: "ADMIN",
        expiresAt: Date.now() + 60_000,
      });

      // The archive itself still succeeded; only the flush reports the loss.
      await expect(flushAuditLogWrites()).rejects.toThrow(/audit insert refused/);
    });
  });
});
