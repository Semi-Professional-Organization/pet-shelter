import { describe, it, expect, beforeEach, vi } from "vitest";
import { verifyPassword } from "@/lib/security/crypto";
import { INVITE_TTL_HOURS } from "@/lib/domain/member";

/**
 * The access-request writes in `memberStore.ts` (#322), pinned at the Prisma boundary.
 *
 * Every transition is one conditional write, and its WHERE clause is the whole of the race
 * safety: two Super Admins acting on one request at once, one approving a request that lapsed
 * while the page was open, or one deciding from a page loaded before the requester renewed the
 * request, must find no row to update. A stateful fake evaluates whatever clause it is handed, so
 * the clause itself is asserted here; what the actions do with a `null` from these functions is
 * covered over such a fake in `members.test.ts`.
 *
 * The decisions (approve, invite, reject) are one `update` that returns the row. Prisma answers
 * "nothing matched" with P2025, which these functions turn into `null`.
 *
 * Only the client is doubled. Hashing is real, so the token a function returns can be checked
 * against the hash it wrote.
 */

const db = vi.hoisted(() => ({
  user: {
    update: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

import {
  countLiveAccessRequests,
  createAccessRequest,
  inviteFromAccessRequest,
  listActiveSuperAdminEmails,
  recordLogin,
  rejectAccessRequestRecord,
  renewLapsedAccessRequest,
} from "@/lib/server/memberStore";

const NOW = new Date("2026-12-16T12:00:00.000Z");
/** The request's expiry as the deciding administrator's page showed it. */
const SEEN_EXPIRY = new Date("2026-12-20T12:00:00.000Z");
const REQUEST_ID = "usr-request-1";
const APPROVER_ID = "usr-super-1";
const HOUR_MS = 60 * 60 * 1000;

/** A `users` row as MEMBER_SELECT reads it: a live request, unless overridden. */
function requestRow(overrides: Record<string, unknown> = {}) {
  return {
    id: REQUEST_ID,
    email: "aisyah@example.org",
    name: "Aisyah Rahman",
    role: "STAFF",
    status: "PENDING",
    lastLoginAt: null,
    invitedBy: null,
    inviteTokenHash: null,
    inviteTokenExpiresAt: null,
    accessRequestExpiresAt: new Date("2026-12-20T12:00:00.000Z"),
    accessRequestNote: "I walk the dogs on Saturdays.",
    createdAt: new Date("2026-12-13T12:00:00.000Z"),
    updatedAt: new Date("2026-12-13T12:00:00.000Z"),
    ...overrides,
  };
}

interface WriteArgs {
  where: Record<string, unknown>;
  data: Record<string, unknown>;
  select?: Record<string, unknown>;
}

/** The one conditional `updateMany` the function under test made. */
function theUpdateMany(): WriteArgs {
  expect(db.user.updateMany).toHaveBeenCalledTimes(1);
  return db.user.updateMany.mock.calls[0][0] as WriteArgs;
}

/**
 * The one conditional `update` a decision made, and proof it made nothing else: no `updateMany`
 * whose count would need a second query to read the row, and no read after the write, which
 * could fail once the write had already landed.
 */
function theUpdate(): WriteArgs {
  expect(db.user.update).toHaveBeenCalledTimes(1);
  expect(db.user.updateMany).not.toHaveBeenCalled();
  expect(db.user.findUnique).not.toHaveBeenCalled();
  return db.user.update.mock.calls[0][0] as WriteArgs;
}

/** What Prisma throws when an `update` filter matches no row. */
function recordNotFound() {
  return Object.assign(new Error("No record was found for an update."), { code: "P2025" });
}

function invite(mode: "approve" | "invite", name?: string) {
  const common = { userId: REQUEST_ID, role: "ANIMAL_MANAGER" as const, invitedBy: APPROVER_ID, name, now: NOW };
  return mode === "approve"
    ? inviteFromAccessRequest({ ...common, mode, expectedExpiresAt: SEEN_EXPIRY })
    : inviteFromAccessRequest({ ...common, mode });
}

beforeEach(() => {
  for (const fn of Object.values(db.user)) fn.mockReset();
  db.user.updateMany.mockResolvedValue({ count: 1 });
  // The row as the write left it, which is what Postgres returns from an UPDATE.
  db.user.update.mockImplementation(async ({ data }: WriteArgs) => requestRow(data));
});

describe("inviteFromAccessRequest", () => {
  it('mode "approve" updates only the PENDING request the approver saw, and only while it is live', async () => {
    await invite("approve");

    // Without `gt`, Approve would admit a request that lapsed while the approver's page was
    // open; without `equals`, one the requester renewed since, with a name and note nobody read;
    // without the status, it would re-invite a member.
    expect(theUpdate().where).toEqual({
      id: REQUEST_ID,
      status: "PENDING",
      accessRequestExpiresAt: { equals: SEEN_EXPIRY, gt: NOW },
    });
  });

  it('mode "invite" accepts a PENDING or a REJECTED row, lapsed or not, and nothing else', async () => {
    await invite("invite", "Nurul Aina");

    const { where } = theUpdate();
    // No expiry condition: Invite is how an administrator lets in an address whose request lapsed.
    expect(where).toEqual({ id: REQUEST_ID, status: { in: expect.any(Array) } });
    expect([...(where.status as { in: string[] }).in].sort()).toEqual(["PENDING", "REJECTED"]);
  });

  it('mode "invite" renames the member to the name the administrator typed, trimmed', async () => {
    await invite("invite", "  Nurul Aina  ");

    expect(theUpdate().data.name).toBe("Nurul Aina");
  });

  it.each(["approve", "invite"] as const)(
    "%s: turns the row into an ordinary invitation and clears the request",
    async (mode) => {
      await invite(mode);

      const { data } = theUpdate();
      expect(data).toMatchObject({
        status: "INVITED",
        role: "ANIMAL_MANAGER",
        invitedBy: APPROVER_ID,
        accessRequestExpiresAt: null,
        accessRequestNote: null,
        inviteTokenExpiresAt: new Date(NOW.getTime() + INVITE_TTL_HOURS * HOUR_MS),
      });
      expect(typeof data.inviteTokenHash).toBe("string");
      // The request's unusable password stays until the invitation is redeemed.
      expect(data).not.toHaveProperty("passwordHash");
      expect(data).not.toHaveProperty("email");
    }
  );

  it.each(["approve", "invite"] as const)(
    "%s: returns the raw token whose hash it stored, and the row the write itself returned",
    async (mode) => {
      const issued = await invite(mode);

      const { data, select } = theUpdate();
      expect(issued).not.toBeNull();
      expect(issued!.token).not.toBe(data.inviteTokenHash);
      await expect(verifyPassword(issued!.token, data.inviteTokenHash as string)).resolves.toBe(true);
      expect(issued!.expiresAt).toEqual(new Date(NOW.getTime() + INVITE_TTL_HOURS * HOUR_MS));
      // The member comes back from the write, so there is no second query to fail after it.
      expect(select).toMatchObject({ id: true, status: true, inviteTokenHash: true });
      expect(issued!.member).toMatchObject({ id: REQUEST_ID, status: "INVITED", hasPendingInvite: true });
      expect(issued!.member).not.toHaveProperty("inviteTokenHash");
    }
  );

  it.each(["approve", "invite"] as const)(
    "%s: returns null, and so no token, when the row no longer qualified",
    async (mode) => {
      db.user.update.mockRejectedValue(recordNotFound());

      await expect(invite(mode)).resolves.toBeNull();
      theUpdate();
    }
  );

  it.each(["approve", "invite"] as const)("%s: lets any other failure through", async (mode) => {
    const outage = Object.assign(new Error("Can't reach database server"), { code: "P1001" });
    db.user.update.mockRejectedValue(outage);

    // Not `null`: "someone else decided" would be a false answer to an outage.
    await expect(invite(mode)).rejects.toBe(outage);
  });
});

describe("rejectAccessRequestRecord", () => {
  it("declines only the PENDING request the administrator saw, lapsed or not", async () => {
    await rejectAccessRequestRecord(REQUEST_ID, SEEN_EXPIRY);

    // Only `equals`, no `gt`: a lapsed request can still be rejected (#322), but not once the
    // requester has renewed it, which moves the expiry. A status condition is what stops Reject
    // from locking out a member who is already ACTIVE.
    expect(theUpdate().where).toEqual({
      id: REQUEST_ID,
      status: "PENDING",
      accessRequestExpiresAt: { equals: SEEN_EXPIRY },
    });
  });

  it("sets REJECTED and keeps the requester's name, address and note", async () => {
    await rejectAccessRequestRecord(REQUEST_ID, SEEN_EXPIRY);

    const { data } = theUpdate();
    expect(data.status).toBe("REJECTED");
    for (const kept of ["accessRequestNote", "name", "email", "role", "passwordHash", "inviteTokenHash"]) {
      expect(data, `reject must not write ${kept}`).not.toHaveProperty(kept);
    }
  });

  it("returns the rejected record as the write returned it, note included", async () => {
    const rejected = await rejectAccessRequestRecord(REQUEST_ID, SEEN_EXPIRY);

    expect(theUpdate().select).toMatchObject({ id: true, status: true, accessRequestNote: true });
    expect(rejected).toMatchObject({
      id: REQUEST_ID,
      status: "REJECTED",
      accessRequestNote: "I walk the dogs on Saturdays.",
    });
  });

  it("returns null when the row no longer qualified", async () => {
    db.user.update.mockRejectedValue(recordNotFound());

    await expect(rejectAccessRequestRecord(REQUEST_ID, SEEN_EXPIRY)).resolves.toBeNull();
    theUpdate();
  });

  it("lets any other failure through", async () => {
    const outage = Object.assign(new Error("Can't reach database server"), { code: "P1001" });
    db.user.update.mockRejectedValue(outage);

    await expect(rejectAccessRequestRecord(REQUEST_ID, SEEN_EXPIRY)).rejects.toBe(outage);
  });
});

describe("renewLapsedAccessRequest", () => {
  const renewal = {
    email: "  Aisyah@Example.org ",
    name: "  Aisyah Rahman ",
    note: "Asking again.",
    expiresAt: new Date("2026-12-23T12:00:00.000Z"),
    now: NOW,
  };

  it("renews only a PENDING request whose expiry has passed", async () => {
    await renewLapsedAccessRequest(renewal);

    // A live request is not extended by asking again, and a rejected one or a real account
    // is never touched by the public form.
    expect(theUpdateMany().where).toEqual({
      email: "aisyah@example.org",
      status: "PENDING",
      accessRequestExpiresAt: { lte: NOW },
    });
  });

  it("refreshes the name, note and expiry, and nothing that grants access", async () => {
    await renewLapsedAccessRequest(renewal);

    const { data } = theUpdateMany();
    expect(data).toMatchObject({
      name: "Aisyah Rahman",
      accessRequestNote: "Asking again.",
      accessRequestExpiresAt: renewal.expiresAt,
    });
    for (const untouched of ["status", "role", "passwordHash", "inviteTokenHash", "email"]) {
      expect(data, `renewal must not write ${untouched}`).not.toHaveProperty(untouched);
    }
  });

  it("reports whether a row was renewed", async () => {
    await expect(renewLapsedAccessRequest(renewal)).resolves.toBe(true);

    db.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(renewLapsedAccessRequest(renewal)).resolves.toBe(false);
  });
});

describe("countLiveAccessRequests", () => {
  it("counts PENDING requests whose expiry is still ahead of now", async () => {
    db.user.count.mockResolvedValue(7);

    await expect(countLiveAccessRequests(NOW)).resolves.toBe(7);
    expect(db.user.count).toHaveBeenCalledWith({
      where: { status: "PENDING", accessRequestExpiresAt: { gt: NOW } },
    });
  });
});

describe("createAccessRequest", () => {
  it("records a PENDING STAFF row holding the given unusable hash, and no invitation", async () => {
    db.user.create.mockResolvedValue(requestRow());
    const expiresAt = new Date("2026-12-23T12:00:00.000Z");

    const record = await createAccessRequest({
      email: "  Aisyah@Example.org ",
      name: " Aisyah Rahman ",
      note: "I walk the dogs on Saturdays.",
      passwordHash: "salt:unusable-hash",
      expiresAt,
    });

    expect(db.user.create).toHaveBeenCalledTimes(1);
    const { data } = db.user.create.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      email: "aisyah@example.org",
      name: "Aisyah Rahman",
      role: "STAFF",
      status: "PENDING",
      passwordHash: "salt:unusable-hash",
      accessRequestExpiresAt: expiresAt,
      accessRequestNote: "I walk the dogs on Saturdays.",
    });
    // A request is not an invitation: nothing here could be redeemed.
    expect(data).not.toHaveProperty("inviteTokenHash");
    expect(data).not.toHaveProperty("invitedBy");
    expect(record.status).toBe("PENDING");
  });
});

describe("listActiveSuperAdminEmails", () => {
  it("reads ACTIVE Super Admins, legacy ADMIN rows included", async () => {
    db.user.findMany.mockResolvedValue([
      { email: "director@hopeforstrays.org" },
      { email: "legacy-admin@hopeforstrays.org" },
    ]);

    await expect(listActiveSuperAdminEmails()).resolves.toEqual([
      "director@hopeforstrays.org",
      "legacy-admin@hopeforstrays.org",
    ]);

    expect(db.user.findMany).toHaveBeenCalledTimes(1);
    const { where } = db.user.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(where).toEqual({ status: "ACTIVE", role: { in: expect.any(Array) } });
    expect([...(where.role as { in: string[] }).in].sort()).toEqual(["ADMIN", "SUPER_ADMIN"]);
  });
});

describe("recordLogin", () => {
  it("stamps the login and asks for no column back but the id", async () => {
    // Without a select, Prisma reads every column back, so a deploy that runs ahead of the
    // #322 migration would lose the stamp to an unknown-column error. Sign-in reads only
    // columns that existed before #322; this write must not be the exception.
    db.user.update.mockResolvedValue({ id: "usr-staff-1" });

    await recordLogin("usr-staff-1");

    expect(db.user.update).toHaveBeenCalledOnce();
    const args = db.user.update.mock.calls[0][0];
    expect(args.where).toEqual({ id: "usr-staff-1" });
    expect(args.data.lastLoginAt).toBeInstanceOf(Date);
    expect(args.select).toEqual({ id: true });
  });
});
