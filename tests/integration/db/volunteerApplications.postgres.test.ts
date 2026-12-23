import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Holds the work instead of running it: nothing here may send an email.
const scheduled = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => Promise<unknown>) => void scheduled.push(work),
}));

import { submitVolunteerApplicationAction } from "@/actions/volunteers";
import { rateLimitKeyDigest } from "@/lib/security/sharedRateLimit";
import { disconnectPrisma, prisma } from "@/lib/server/prisma";
import {
  deleteExpiredVolunteerApplications,
  deleteVolunteerApplication,
  listVolunteerApplications,
} from "@/lib/server/volunteerApplicationRepository";
import type { VolunteerApplicationInput } from "@/lib/validations/volunteer";
import { assertDatabaseReachable, requireDatabaseUrl } from "./support/database";

/**
 * Volunteer applications against a real server (#263): that the row reads back as it was sent, that
 * callers racing on one email cannot store more than its budget, that only old rows are deleted, and
 * what the coordinator's list reads and removes (#264).
 * Every row this file writes has PROBE_EMAIL. The deletion under test takes any row that is old enough.
 */
const PROBE_EMAIL = "applicant@volunteer.probe.test";
const APPLICATION: VolunteerApplicationInput = {
  name: "Nur 'Ain O\"Brien 陈",
  email: PROBE_EMAIL,
  phone: "+60 12-345 6789",
  helpTypes: ["projects", "shifts"],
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
        helpTypes: ["shifts", "projects"],
        availableDays: ["tue", "sun"],
        notes: "After 10 am; {a,b} NULL \\ 🐾",
        consentedAt: expect.any(Date),
        createdAt: expect.any(Date),
      },
    ]);
    expect(rows[0].consentedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("deletes an application after 31 days and not before", async () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const row = { name: "Probe", email: PROBE_EMAIL, phone: "012-345 6789", consentedAt: new Date() };
    await prisma.volunteerApplication.createMany({
      data: [
        { ...row, notes: "32 days", createdAt: new Date(Date.now() - 32 * DAY_MS) },
        { ...row, notes: "30 days", createdAt: new Date(Date.now() - 30 * DAY_MS) },
      ],
    });

    await deleteExpiredVolunteerApplications();

    const left = await prisma.volunteerApplication.findMany({ where: { email: PROBE_EMAIL } });
    expect(left.map((application) => application.notes)).toEqual(["30 days"]);
  });

  it("lists every application, oldest first, and deletes one of them", async () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const row = { name: "Probe", email: PROBE_EMAIL, phone: "012-345 6789", consentedAt: new Date() };
    const received = (days: number) => new Date(Date.now() - days * DAY_MS);
    await prisma.volunteerApplication.createMany({
      data: [
        { ...row, notes: "today", createdAt: received(0) },
        { ...row, notes: "32 days", createdAt: received(32) },
        { ...row, notes: "5 days", createdAt: received(5) },
      ],
    });
    const listed = async () =>
      (await listVolunteerApplications()).filter((application) => application.email === PROBE_EMAIL);

    const before = await listed();
    expect(before.map((application) => application.notes)).toEqual(["32 days", "5 days", "today"]);
    expect(before[0].expiresAt.getTime() - before[0].createdAt.getTime()).toBe(31 * DAY_MS);

    expect(await deleteVolunteerApplication(before[0].id)).toBe(true);
    expect((await listed()).map((application) => application.notes)).toEqual(["5 days", "today"]);
    expect(await deleteVolunteerApplication(before[0].id)).toBe(false);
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
