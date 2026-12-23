import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The email is not under test, and nothing here may send one.
const scheduled = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => Promise<unknown>) => void scheduled.push(work),
}));

import { submitVolunteerApplicationAction } from "@/actions/volunteers";
import { rateLimitKeyDigest } from "@/lib/security/sharedRateLimit";
import { disconnectPrisma, prisma } from "@/lib/server/prisma";
import type { VolunteerApplicationInput } from "@/lib/validations/volunteer";
import { assertDatabaseReachable, requireDatabaseUrl } from "./support/database";

/**
 * Volunteer applications against a real server (#263): that the row reads back as it was sent, and
 * that callers racing on one email cannot store more than its budget. Every row this file writes has
 * PROBE_EMAIL, and only those are deleted.
 */
const PROBE_EMAIL = "applicant@volunteer.probe.test";
const APPLICATION: VolunteerApplicationInput = {
  name: "Nur 'Ain O\"Brien 陈",
  email: PROBE_EMAIL,
  phone: "+60 12-345 6789",
  helpTypes: ["csr", "shifts"],
  availableDays: ["sun", "tue"],
  notes: "After 10\0am; {a,b} NULL \\ 🐾",
  consent: true,
};

async function clean(): Promise<void> {
  await prisma.volunteerApplication.deleteMany({ where: { email: PROBE_EMAIL } });
  await prisma.rateLimitBucket.deleteMany({
    where: { key: rateLimitKeyDigest(`volunteer:email:${PROBE_EMAIL}`) },
  });
}

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
});
beforeEach(async () => {
  scheduled.length = 0;
  // Above the chance at which the limiter also schedules its own sweep of old rows.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  await clean();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await clean();
  await disconnectPrisma();
});

describe("volunteer applications in PostgreSQL", () => {
  it("stores what was sent, with the time of consent", async () => {
    const before = Date.now();
    expect(await submitVolunteerApplicationAction(APPLICATION)).toStrictEqual({ success: true });

    const rows = await prisma.volunteerApplication.findMany({ where: { email: PROBE_EMAIL } });
    expect(rows).toStrictEqual([
      {
        id: expect.any(String),
        name: "Nur 'Ain O\"Brien 陈",
        email: PROBE_EMAIL,
        phone: "+60 12-345 6789",
        helpTypes: ["shifts", "csr"],
        availableDays: ["tue", "sun"],
        notes: "After 10 am; {a,b} NULL \\ 🐾",
        consentedAt: expect.any(Date),
        createdAt: expect.any(Date),
      },
    ]);
    expect(rows[0].consentedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(scheduled).toHaveLength(1);
  });

  it("stores ten of fifteen sent at once from one email, and emails about those ten", async () => {
    const results = await Promise.all(
      Array.from({ length: 15 }, () => submitVolunteerApplicationAction(APPLICATION))
    );

    expect(results.filter((result) => result.success)).toHaveLength(10);
    expect(await prisma.volunteerApplication.count({ where: { email: PROBE_EMAIL } })).toBe(10);
    expect(scheduled).toHaveLength(10);
  });
});
