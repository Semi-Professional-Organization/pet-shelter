import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { uniqueViolationOn } from "@/lib/server/uniqueViolation";
import {
  countLiveAccessRequests,
  createAccessRequest,
  inviteFromAccessRequest,
  rejectAccessRequestRecord,
  renewLapsedAccessRequest,
  unusablePasswordHash,
  verifyInviteToken,
} from "@/lib/server/memberStore";
import { requireDatabaseUrl, assertDatabaseReachable } from "./support/database";

/**
 * The access-request writes (#322), against a real PostgreSQL server.
 *
 * The unit tier checks these as Prisma arguments evaluated by a fake. What only a server can
 * answer is whether the conditions mean what they say: the timestamp comparisons that decide
 * "lapsed", the enum filters, the conditional updates that make two administrators acting at
 * once change one row once, and the shape of the duplicate-address error that
 * `requestAccessAction` reads as "already asked".
 *
 * Every row this file writes has an address under PROBE_DOMAIN, and only those rows are
 * deleted, so the file is safe beside a seeded database.
 */

const PROBE_DOMAIN = "access-request.probe.test";
const DAY = 24 * 60 * 60 * 1000;

let n = 0;
function probeEmail(label: string): string {
  n += 1;
  return `${label}-${n}@${PROBE_DOMAIN}`;
}

async function cleanProbeRequests(): Promise<void> {
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${PROBE_DOMAIN}` } } });
}

async function request(email: string, expiresAt: Date, note: string | null = "I foster cats") {
  return createAccessRequest({
    email,
    name: "Probe Requester",
    note,
    passwordHash: await unusablePasswordHash(),
    expiresAt,
  });
}

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
});

beforeEach(async () => {
  await cleanProbeRequests();
});

afterAll(async () => {
  await cleanProbeRequests();
  await disconnectPrisma();
});

describe("access requests in PostgreSQL", () => {
  it("stores a request as PENDING STAFF with its note and expiry", async () => {
    const expiresAt = new Date(Date.now() + 7 * DAY);
    const created = await request(probeEmail("new"), expiresAt);

    const row = await prisma.user.findUnique({ where: { id: created.id } });
    expect(row?.status).toBe("PENDING");
    expect(row?.role).toBe("STAFF");
    expect(row?.accessRequestNote).toBe("I foster cats");
    expect(row?.accessRequestExpiresAt?.getTime()).toBe(expiresAt.getTime());
    expect(row?.inviteTokenHash).toBeNull();
  });

  it("refuses a second request for one address with a P2002 that names email", async () => {
    // requestAccessAction reads exactly this as "this address already asked" and gives the
    // same reply; any other unique violation would be an outage.
    const email = probeEmail("dup");
    await request(email, new Date(Date.now() + DAY));

    const results = await Promise.allSettled([
      request(email, new Date(Date.now() + DAY)),
      request(email, new Date(Date.now() + DAY)),
    ]);

    for (const result of results) {
      expect(result.status).toBe("rejected");
      const err = (result as PromiseRejectedResult).reason;
      expect((err as { code?: string }).code).toBe("P2002");
      expect(uniqueViolationOn(err, "email")).toBe(true);
    }
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("counts only requests that are PENDING and not yet lapsed", async () => {
    const before = await countLiveAccessRequests();
    await request(probeEmail("live"), new Date(Date.now() + DAY));
    await request(probeEmail("lapsed"), new Date(Date.now() - DAY));
    const rejected = await request(probeEmail("rejected"), new Date(Date.now() + DAY));
    await rejectAccessRequestRecord(rejected.id);

    expect(await countLiveAccessRequests()).toBe(before + 1);
  });

  it("renews only a lapsed PENDING request", async () => {
    const lapsed = probeEmail("lapsed");
    const live = probeEmail("live");
    const declined = probeEmail("declined");
    await request(lapsed, new Date(Date.now() - DAY), "old note");
    await request(live, new Date(Date.now() + DAY), "live note");
    const rejected = await request(declined, new Date(Date.now() - DAY), "declined note");
    await rejectAccessRequestRecord(rejected.id);

    const newExpiry = new Date(Date.now() + 7 * DAY);
    const renew = (email: string) =>
      renewLapsedAccessRequest({ email, name: "Renamed", note: "new note", expiresAt: newExpiry });

    expect(await renew(lapsed)).toBe(true);
    expect(await renew(live)).toBe(false);
    expect(await renew(declined)).toBe(false);

    const rows = await prisma.user.findMany({
      where: { email: { in: [lapsed, live, declined] } },
      select: { email: true, name: true, accessRequestNote: true, status: true },
    });
    const byEmail = Object.fromEntries(rows.map((r) => [r.email, r]));
    expect(byEmail[lapsed]).toMatchObject({ name: "Renamed", accessRequestNote: "new note", status: "PENDING" });
    expect(byEmail[live]).toMatchObject({ name: "Probe Requester", accessRequestNote: "live note" });
    expect(byEmail[declined]).toMatchObject({ status: "REJECTED", accessRequestNote: "declined note" });
  });

  it("approves a live request into an invitation whose token redeems", async () => {
    const email = probeEmail("approve");
    const created = await request(email, new Date(Date.now() + DAY));

    const issued = await inviteFromAccessRequest({
      userId: created.id,
      role: "ANIMAL_MANAGER",
      invitedBy: "probe-super-admin",
      mode: "approve",
    });

    expect(issued?.member).toMatchObject({
      status: "INVITED",
      role: "ANIMAL_MANAGER",
      invitedBy: "probe-super-admin",
      accessRequestExpiresAt: null,
      accessRequestNote: null,
      hasPendingInvite: true,
    });
    // The same check /admin/invite runs: the link the email carries works.
    const verified = await verifyInviteToken(email, issued!.token);
    expect(verified.ok).toBe(true);
  });

  it("will not approve a lapsed request, but Invite takes it and a rejected one", async () => {
    const lapsed = await request(probeEmail("lapsed"), new Date(Date.now() - 1000));
    const declined = await request(probeEmail("declined"), new Date(Date.now() + DAY));
    await rejectAccessRequestRecord(declined.id);

    const approveLapsed = await inviteFromAccessRequest({
      userId: lapsed.id,
      role: "STAFF",
      invitedBy: "probe-super-admin",
      mode: "approve",
    });
    expect(approveLapsed).toBeNull();
    expect((await prisma.user.findUnique({ where: { id: lapsed.id } }))?.status).toBe("PENDING");

    for (const id of [lapsed.id, declined.id]) {
      const invited = await inviteFromAccessRequest({
        userId: id,
        role: "STAFF",
        invitedBy: "probe-super-admin",
        mode: "invite",
        name: "Renamed By Admin",
      });
      expect(invited?.member).toMatchObject({ status: "INVITED", name: "Renamed By Admin" });
    }
  });

  it("lets exactly one of two simultaneous decisions on a request win", async () => {
    const created = await request(probeEmail("race"), new Date(Date.now() + DAY));

    const [approved, rejected] = await Promise.all([
      inviteFromAccessRequest({
        userId: created.id,
        role: "STAFF",
        invitedBy: "probe-admin-a",
        mode: "approve",
      }),
      rejectAccessRequestRecord(created.id),
    ]);

    const winners = [approved, rejected].filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    const row = await prisma.user.findUnique({ where: { id: created.id } });
    expect(row?.status).toBe(approved ? "INVITED" : "REJECTED");
    // The loser changed nothing: a rejected row has no live token, an invited one no note.
    if (approved) expect(row?.accessRequestNote).toBeNull();
    else expect(row?.inviteTokenHash).toBeNull();
  });

  it("rejects once, keeps the note, and refuses a second rejection", async () => {
    const created = await request(probeEmail("reject"), new Date(Date.now() + DAY), "keep me");

    const first = await rejectAccessRequestRecord(created.id);
    const second = await rejectAccessRequestRecord(created.id);

    expect(first).toMatchObject({ status: "REJECTED", accessRequestNote: "keep me" });
    expect(second).toBeNull();
  });

  it("never lets a request row redeem an invitation it was not given", async () => {
    // A PENDING row has no token at all; verifyInviteToken must refuse it rather than
    // treat "no hash" as a match.
    const email = probeEmail("no-token");
    await request(email, new Date(Date.now() + DAY));
    const verified = await verifyInviteToken(email, "anything");
    expect(verified.ok).toBe(false);
  });
});
