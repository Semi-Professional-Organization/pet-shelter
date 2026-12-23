import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ user: { deleteMany: vi.fn() } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

import { GET as deleteExpired } from "@/app/api/cron/expired-access-requests/route";

/**
 * The daily deletion of old access requests (#346). The route and the store run, and Prisma is
 * doubled, so what is pinned is the condition. Which rows it matches in PostgreSQL is in
 * `db/accessRequests.postgres.test.ts`.
 */
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-03-31T04:15:00.000Z"), toFake: ["Date"] });
  db.user.deleteMany.mockReset().mockResolvedValue({ count: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the daily deletion of access requests", () => {
  it("deletes requests that lapsed or were declined more than 31 days ago, and nothing else", async () => {
    const response = await deleteExpired();

    expect(response.status).toBe(204);
    const monthAgo = new Date("2027-02-28T04:15:00.000Z");
    // Whole, not a subset: `users` also holds every staff account, and each part keeps some of them
    // out of reach.
    expect(db.user.deleteMany.mock.calls).toStrictEqual([
      [
        {
          where: {
            lastLoginAt: null,
            invitedBy: null,
            OR: [
              { status: "PENDING", accessRequestExpiresAt: { lt: monthAgo } },
              { status: "REJECTED", updatedAt: { lt: monthAgo } },
            ],
          },
        },
      ],
    ]);
  });

  it("does not report success when the database fails", async () => {
    db.user.deleteMany.mockRejectedValue(new Error("connection refused"));
    await expect(deleteExpired()).rejects.toThrow("connection refused");
  });
});
