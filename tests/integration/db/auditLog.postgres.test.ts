import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { flushAuditLogWrites, recordAuditLog } from "@/lib/domain/auditLog";
import { requireDatabaseUrl, assertDatabaseReachable, isDatabaseReady } from "./support/database";

/**
 * An audit entry's details against a real jsonb column (#368). Only the server refuses the two
 * characters below, so a double that accepts any object cannot show that the entry is kept.
 */
const TARGET = `probe-2999-audit-${crypto.randomUUID()}`;
const NUL = String.fromCharCode(0);
/** The first half of an emoji: what cutting text to a length can leave. */
const HALF_EMOJI = String.fromCharCode(0xd83d);

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
});

afterAll(async () => {
  if (isDatabaseReady()) await prisma.auditLog.deleteMany({ where: { targetId: TARGET } });
  await disconnectPrisma();
});

describe("recordAuditLog against PostgreSQL", () => {
  it("keeps an entry whose details hold a NUL or half an emoji, without those characters", async () => {
    recordAuditLog({
      actorId: "probe-coordinator-id",
      actorEmail: "coordinator@example.test",
      actorRole: "VOLUNTEER_COORDINATOR",
      action: "HOME_VISIT_RECORDED",
      entity: "AdoptionApplication",
      entityId: TARGET,
      details: {
        coordinatorNotes: `Good yard${NUL}, quiet street`,
        visits: [{ location: `Jalan Contoh ${HALF_EMOJI}`, count: 2 }],
        whole: "Bella 🐶",
      },
    });
    await flushAuditLogWrites();

    const stored = await prisma.auditLog.findFirst({ where: { targetId: TARGET } });
    const expected = {
      coordinatorNotes: "Good yard, quiet street",
      visits: [{ location: "Jalan Contoh ", count: 2 }],
      whole: "Bella 🐶",
    };
    expect(stored?.metadata).toEqual(expected);
    expect(JSON.parse(stored?.details ?? "null")).toEqual(expected);
  });
});
