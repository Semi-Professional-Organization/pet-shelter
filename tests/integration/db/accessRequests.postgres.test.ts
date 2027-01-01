import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { uniqueViolationOn } from "@/lib/server/uniqueViolation";
import {
  countLiveAccessRequests,
  createAccessRequest,
  deleteExpiredAccessRequests,
  inviteFromAccessRequest,
  rejectAccessRequestRecord,
  renewLapsedAccessRequest,
  unusablePasswordHash,
  verifyInviteToken,
  type MemberRecord,
} from "@/lib/server/memberStore";
import { requireDatabaseUrl, assertDatabaseReachable } from "./support/database";

/**
 * The access-request writes (#322), against a real PostgreSQL server.
 *
 * The unit tier checks these as Prisma arguments evaluated by a fake. What only a server can
 * answer is whether the conditions mean what they say: the timestamp comparisons that decide
 * "lapsed", the exact-match on the expiry a page was shown that keeps a decision off a renewed
 * request, the enum filters, the conditional updates that let only the first of two decisions
 * change a row, and the shape of the duplicate-address error that `requestAccessAction` reads as
 * "already asked".
 *
 * The decisions here run one after the other. Two UPDATEs genuinely in flight on one row (the
 * second waiting on the first's lock, then re-checking its WHERE) are not exercised: approval
 * hashes a token before it writes, so started together, reject always lands first. The deletion is
 * tested that way, against a renewal.
 *
 * Every row this file writes has an address under PROBE_DOMAIN, and clearing up deletes only those.
 * The deletion under test takes any request that is old enough, which the seed never creates.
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

/** The expiry a page showing this request was given, as the actions turn it back into a Date. */
function seen(row: MemberRecord): Date {
  return new Date(row.accessRequestExpiresAt!);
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
    expect(await rejectAccessRequestRecord(rejected.id, seen(rejected))).not.toBeNull();

    expect(await countLiveAccessRequests()).toBe(before + 1);
  });

  it("renews only a lapsed PENDING request", async () => {
    const lapsed = probeEmail("lapsed");
    const live = probeEmail("live");
    const declined = probeEmail("declined");
    await request(lapsed, new Date(Date.now() - DAY), "old note");
    await request(live, new Date(Date.now() + DAY), "live note");
    const rejected = await request(declined, new Date(Date.now() - DAY), "declined note");
    expect(await rejectAccessRequestRecord(rejected.id, seen(rejected))).not.toBeNull();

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

  it("approves a live request, given the expiry its page was shown, into an invitation whose token redeems", async () => {
    const email = probeEmail("approve");
    const created = await request(email, new Date(Date.now() + DAY));

    // The expiry goes to the page as an ISO string and back as a Date, and must still equal the
    // stored TIMESTAMP(3) exactly, or no approval would ever match.
    const issued = await inviteFromAccessRequest({
      userId: created.id,
      role: "ANIMAL_MANAGER",
      invitedBy: "probe-super-admin",
      mode: "approve",
      expectedExpiresAt: seen(created),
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
    expect(await rejectAccessRequestRecord(declined.id, seen(declined))).not.toBeNull();

    const approveLapsed = await inviteFromAccessRequest({
      userId: lapsed.id,
      role: "STAFF",
      invitedBy: "probe-super-admin",
      mode: "approve",
      expectedExpiresAt: seen(lapsed),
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

  it("rejected first, a request cannot then be approved from a page that still shows it", async () => {
    const created = await request(probeEmail("reject-first"), new Date(Date.now() + DAY));

    const rejected = await rejectAccessRequestRecord(created.id, seen(created));
    const approved = await inviteFromAccessRequest({
      userId: created.id,
      role: "STAFF",
      invitedBy: "probe-admin-b",
      mode: "approve",
      expectedExpiresAt: seen(created),
    });

    expect(rejected).not.toBeNull();
    expect(approved).toBeNull();
    const row = await prisma.user.findUnique({ where: { id: created.id } });
    // The approval changed nothing: no token on a rejected row, and the note still kept.
    expect(row).toMatchObject({ status: "REJECTED", inviteTokenHash: null, accessRequestNote: "I foster cats" });
  });

  it("approved first, a request cannot then be rejected from a page that still shows it", async () => {
    const created = await request(probeEmail("approve-first"), new Date(Date.now() + DAY));

    const approved = await inviteFromAccessRequest({
      userId: created.id,
      role: "STAFF",
      invitedBy: "probe-admin-a",
      mode: "approve",
      expectedExpiresAt: seen(created),
    });
    const rejected = await rejectAccessRequestRecord(created.id, seen(created));

    expect(approved).not.toBeNull();
    expect(rejected).toBeNull();
    const row = await prisma.user.findUnique({ where: { id: created.id } });
    // The rejection changed nothing: the invitation and its token are intact.
    expect(row?.status).toBe("INVITED");
    expect(row?.inviteTokenHash).not.toBeNull();
    expect((await verifyInviteToken(created.email, approved!.token)).ok).toBe(true);
  });

  it("keeps a decision made from a page loaded before a renewal off the renewed request", async () => {
    const email = probeEmail("renewed");
    const created = await request(email, new Date(Date.now() - DAY), "old note");
    // The page shows the lapsed request. The requester then asks again.
    const stale = seen(created);
    expect(
      await renewLapsedAccessRequest({ email, name: "Renewed", note: "new note", expiresAt: new Date(Date.now() + 7 * DAY) })
    ).toBe(true);

    expect(await rejectAccessRequestRecord(created.id, stale)).toBeNull();
    expect(
      await inviteFromAccessRequest({
        userId: created.id,
        role: "STAFF",
        invitedBy: "probe-super-admin",
        mode: "approve",
        expectedExpiresAt: stale,
      })
    ).toBeNull();
    const row = await prisma.user.findUnique({ where: { id: created.id } });
    expect(row).toMatchObject({ status: "PENDING", accessRequestNote: "new note", inviteTokenHash: null });
  });

  it("rejects once, keeps the note, and refuses a second rejection", async () => {
    const created = await request(probeEmail("reject"), new Date(Date.now() + DAY), "keep me");

    const first = await rejectAccessRequestRecord(created.id, seen(created));
    const second = await rejectAccessRequestRecord(created.id, seen(created));

    expect(first).toMatchObject({ status: "REJECTED", accessRequestNote: "keep me" });
    expect(second).toBeNull();
  });

  it("deletes a request 31 days after it lapsed or was declined, and not a day before", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
    const row = async (label: string, data: Partial<Prisma.UserCreateInput>) =>
      prisma.user.create({
        data: { email: probeEmail(label), name: label, passwordHash: "unusable", updatedAt: daysAgo(400), ...data },
      });
    await row("lapsed 32 days", { status: "PENDING", accessRequestExpiresAt: daysAgo(32) });
    await row("declined 32 days", { status: "REJECTED", updatedAt: daysAgo(32) });
    await row("lapsed 30 days", { status: "PENDING", accessRequestExpiresAt: daysAgo(30) });
    await row("declined 30 days", { status: "REJECTED", updatedAt: daysAgo(30) });
    await row("live", { status: "PENDING", accessRequestExpiresAt: daysAgo(-7) });
    // Accounts of any age stay, one that still carries an old request's expiry included.
    for (const status of ["ACTIVE", "INVITED", "SUSPENDED"] as const) {
      await row(status, { status, accessRequestExpiresAt: daysAgo(400) });
    }
    // So does an account given a request's status by hand, which leaves its old `updatedAt` in place.
    await row("used account", { status: "REJECTED", lastLoginAt: daysAgo(400) });
    await row("invited account", { status: "REJECTED", invitedBy: "probe-super-admin" });

    await deleteExpiredAccessRequests();

    const left = await prisma.user.findMany({
      where: { email: { endsWith: `@${PROBE_DOMAIN}` } },
      select: { name: true },
    });
    expect(left.map(({ name }) => name).sort()).toEqual(
      [
        "ACTIVE", "INVITED", "SUSPENDED", "declined 30 days", "lapsed 30 days", "live",
        "used account", "invited account",
      ].sort()
    );
  });

  it("counts a declined request's 31 days from the day it was declined, not the day it was made", async () => {
    const created = await request(probeEmail("declined-late"), new Date(Date.now() - 40 * DAY));
    await prisma.user.update({
      where: { id: created.id },
      data: { createdAt: new Date(Date.now() - 47 * DAY), updatedAt: new Date(Date.now() - 47 * DAY) },
    });
    expect(await rejectAccessRequestRecord(created.id, seen(created))).not.toBeNull();

    await deleteExpiredAccessRequests();

    expect((await prisma.user.findUnique({ where: { id: created.id } }))?.status).toBe("REJECTED");
  });

  it("leaves a request alone when its renewal is committed while the deletion waits for the row", async () => {
    const created = await request(probeEmail("renewed-meanwhile"), new Date(Date.now() - 40 * DAY));
    let deletion: Promise<void> | undefined;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: created.id },
        data: { accessRequestExpiresAt: new Date(Date.now() + 7 * DAY) },
      });
      deletion = deleteExpiredAccessRequests();
      // The renewal is not committed yet, so the deletion still sees the old expiry and has to wait.
      await vi.waitFor(async () => {
        const [{ waiting }] = await prisma.$queryRaw<Array<{ waiting: number }>>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'DELETE FROM%users%'`;
        expect(waiting).toBe(1);
      }, 10_000);
    }, { timeout: 20_000 });
    await deletion;

    expect((await prisma.user.findUnique({ where: { id: created.id } }))?.status).toBe("PENDING");
  }, 30_000);

  it("lets a declined address ask again once its row is deleted", async () => {
    const email = probeEmail("again");
    const created = await request(email, new Date(Date.now() + DAY));
    await rejectAccessRequestRecord(created.id, seen(created));
    await prisma.user.update({ where: { id: created.id }, data: { updatedAt: new Date(Date.now() - 32 * DAY) } });

    await deleteExpiredAccessRequests();

    expect((await request(email, new Date(Date.now() + DAY))).status).toBe("PENDING");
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
