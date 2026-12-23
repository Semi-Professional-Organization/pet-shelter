import { readFileSync } from "node:fs";
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { loginAction, logoutAction } from "@/actions/auth";
import { flushAuditLogWrites } from "@/lib/domain/auditLog";
import { hashPassword } from "@/lib/security/crypto";
import { getVerifiedSession } from "@/lib/security/dal";
import { ROLES, USER_STATUSES } from "@/lib/security/permissions";
import { getCurrentSession, startSession } from "@/lib/security/session";
import { SESSION_MAX_AGE_SECONDS, STAFF_SESSION_COOKIE_NAME } from "@/lib/server/auth";
import {
  activateInvitedMember,
  createInvitedMember,
  reissueInvite,
  updateMemberStatusRecord,
  verifyInviteToken,
} from "@/lib/server/memberStore";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { INITIAL_STAFF_USERS } from "@/lib/server/userStore";
import { addAccount, type TestIdentity } from "../../setup/authSession";
import { mockCookieStore, mockRequestHeaders } from "../../setup/nextMocks";
import { requireDatabaseUrl, assertDatabaseReachable, isDatabaseReady } from "./support/database";

/**
 * Staff sign-in against a real PostgreSQL server: the real `loginAction`, Better Auth, the generated
 * client and the tables.
 *
 * The other tiers sign in against an in-memory store, which has no columns, foreign keys or
 * transactions. The library checks the generated client when it starts and never the database, so
 * a missing column would show here and in production, and nowhere else.
 *
 * Every member here has an address under PROBE_DOMAIN, and only those members and their audit rows
 * are deleted. Seeded accounts are read, never written.
 */

const PROBE_DOMAIN = "staff-sign-in.probe.test";
const PASSWORD = "the first probe password";
const OTHER_PASSWORD = "the second probe password";

async function cleanProbes(): Promise<void> {
  const ours = { endsWith: `@${PROBE_DOMAIN}` };
  await prisma.auditLog.deleteMany({ where: { actorEmail: ours } });
  await prisma.user.deleteMany({ where: { email: ours } });
}

function probeIdentity(): TestIdentity {
  const id = `probe-2999-staff-${crypto.randomUUID()}`;
  return { id, email: `${id}@${PROBE_DOMAIN}`, name: "Probe Member", role: ROLES.CONTENT_EDITOR };
}

/** An ACTIVE member whose password is PASSWORD. */
async function createMember(): Promise<TestIdentity> {
  const member = probeIdentity();
  await addAccount({ ...member, passwordHash: await hashPassword(PASSWORD) });
  return member;
}

/** An invited person, and what `verifyInviteToken` hands to the activation. */
async function createInvitee(): Promise<{ userId: string; email: string; inviteTokenHash: string }> {
  const { email, name } = probeIdentity();
  const { token } = await createInvitedMember({ email, name, role: "STAFF", invitedBy: "probe-super-admin" });
  const verified = await verifyInviteToken(email, token);
  if (!verified.ok) throw new Error(verified.reason);
  return { userId: verified.member.id, email, inviteTokenHash: verified.inviteTokenHash };
}

const sessionsOf = (userId: string) => prisma.authSession.findMany({ where: { userId } });
const memberRow = (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, include: { accounts: true } });

function browserCookie(): string | undefined {
  return mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value;
}

/** Signs in through `loginAction`, in a browser of its own, and returns the cookie it then holds. */
async function signIn(member: { email: string }, password = PASSWORD): Promise<string> {
  mockCookieStore.delete(STAFF_SESSION_COOKIE_NAME);
  const result = await loginAction({ email: member.email, password });
  const cookie = browserCookie();
  if (!result.success || !cookie) throw new Error(`Sign-in did not work: ${result.error ?? "no cookie"}`);
  return cookie;
}

/** Another browser, or one still holding a cookie from earlier. */
function browserWith(cookie: string): void {
  mockCookieStore.seed(STAFF_SESSION_COOKIE_NAME, cookie);
}

/** Who the cookie names, and who every guard then sees. */
async function whoIsSignedIn(): Promise<{ session?: string; verified?: string }> {
  return { session: (await getCurrentSession())?.id, verified: (await getVerifiedSession())?.id };
}
const NOBODY = { session: undefined, verified: undefined };

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
});

beforeEach(cleanProbes);

// The harness forgets pending audit writes before each test, so one still in flight would land after
// its member had been cleaned up.
afterEach(flushAuditLogWrites);

afterAll(async () => {
  if (isDatabaseReady()) await cleanProbes();
  await disconnectPrisma();
});

describe("signing in, on Postgres", () => {
  it("opens an account with its password and reads the member back", async () => {
    // Every browser sends these. Neither may reach the session row.
    mockRequestHeaders().set("user-agent", "Probe Browser/1.0");
    mockRequestHeaders().set("x-forwarded-for", "203.0.113.7");
    const member = await createMember();
    const startedAt = Date.now();

    const result = await loginAction({ email: ` ${member.email.toUpperCase()} `, password: PASSWORD });

    const signedIn = { ...member, expiresAt: expect.any(Number) };
    expect(result).toEqual({ success: true, user: signedIn });
    expect(await getVerifiedSession()).toEqual(signedIn);

    const sessions = await sessionsOf(member.id);
    expect(sessions).toHaveLength(1);
    // The library's stand-in for "no address" outside production, where it writes "".
    expect(sessions[0]).toMatchObject({ ipAddress: "127.0.0.1", userAgent: "" });
    const lifetime = sessions[0].expiresAt.getTime() - startedAt;
    expect(Math.abs(lifetime - SESSION_MAX_AGE_SECONDS * 1000)).toBeLessThan(60_000);

    await flushAuditLogWrites();
    expect((await memberRow(member.id)).lastLoginAt?.getTime()).toBeGreaterThanOrEqual(startedAt);
    expect(await prisma.auditLog.findMany({ where: { actorEmail: member.email }, select: { action: true } })).toEqual([
      { action: "AUTH_LOGIN_SUCCESS" },
    ]);
  });

  it("refuses a wrong password, and starts no session", async () => {
    const member = await createMember();

    const refused = await loginAction({ email: member.email, password: OTHER_PASSWORD });

    expect(refused).toMatchObject({ success: false, error: expect.stringMatching(/invalid staff email or password/i) });
    expect(browserCookie()).toBeUndefined();
    expect(await sessionsOf(member.id)).toEqual([]);
    // The account was fine.
    await signIn(member);
  });

  it("refuses a suspended member their own password, and starts no session", async () => {
    const member = await createMember();
    await updateMemberStatusRecord(member.id, USER_STATUSES.SUSPENDED);

    const refused = await loginAction({ email: member.email, password: PASSWORD });

    expect(refused).toMatchObject({ success: false, error: expect.stringMatching(/has been suspended/i) });
    expect(browserCookie()).toBeUndefined();
    expect(await sessionsOf(member.id)).toEqual([]);
    // Only the status stood in the way.
    await updateMemberStatusRecord(member.id, USER_STATUSES.ACTIVE);
    await signIn(member);
  });

  it("clears that member's expired sessions, and nobody else's", async () => {
    const [member, colleague] = [await createMember(), await createMember()];
    await signIn(colleague);
    await signIn(member);
    const expired = [...(await sessionsOf(colleague.id)), ...(await sessionsOf(member.id))].map((row) => row.id);
    const live = await signIn(member);
    await prisma.authSession.updateMany({
      where: { id: { in: expired } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await sessionsOf(member.id)).toHaveLength(2);

    await signIn(member);

    const kept = await sessionsOf(member.id);
    expect(kept).toHaveLength(2);
    expect(kept.filter((row) => expired.includes(row.id))).toEqual([]);
    browserWith(live);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });
    expect((await sessionsOf(colleague.id)).map((row) => row.id)).toEqual([expired[0]]);
  });
});

describe("a session ends, on Postgres", () => {
  it("when the member signs out, in that browser only", async () => {
    const member = await createMember();
    const elsewhere = await signIn(member);
    const here = await signIn(member);
    expect(await sessionsOf(member.id)).toHaveLength(2);

    await logoutAction();

    expect(browserCookie()).toBeUndefined();
    browserWith(here);
    expect(await whoIsSignedIn()).toEqual(NOBODY);
    browserWith(elsewhere);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });
  });

  it("when the same browser signs in again", async () => {
    const member = await createMember();
    const earlier = await signIn(member);

    expect((await loginAction({ email: member.email, password: PASSWORD })).success).toBe(true);

    expect(await sessionsOf(member.id)).toHaveLength(1);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });
    browserWith(earlier);
    expect(await whoIsSignedIn()).toEqual(NOBODY);
  });

  it("when it expires", async () => {
    const member = await createMember();
    await signIn(member);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });

    await prisma.authSession.updateMany({
      where: { userId: member.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await whoIsSignedIn()).toEqual(NOBODY);
  });

  it("when the member is suspended, and reactivating them does not bring it back", async () => {
    const member = await createMember();
    await signIn(member);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });

    await updateMemberStatusRecord(member.id, USER_STATUSES.SUSPENDED);

    expect(await sessionsOf(member.id)).toEqual([]);
    expect(await whoIsSignedIn()).toEqual(NOBODY);

    await updateMemberStatusRecord(member.id, USER_STATUSES.ACTIVE);
    expect(await whoIsSignedIn()).toEqual(NOBODY);
  });

  it("on reactivation too, when a sign-in wrote it just after the suspension", async () => {
    const member = await createMember();
    await signIn(member);
    const [session] = await sessionsOf(member.id);
    await updateMemberStatusRecord(member.id, USER_STATUSES.SUSPENDED);
    await prisma.authSession.create({ data: session });
    // The cookie names a session again, and only the live status refuses it.
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: undefined });

    await updateMemberStatusRecord(member.id, USER_STATUSES.ACTIVE);

    expect(await whoIsSignedIn()).toEqual(NOBODY);
  });

  it("when the member's row is deleted", async () => {
    const member = await createMember();
    await signIn(member);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });

    await prisma.user.delete({ where: { id: member.id } });

    expect(await sessionsOf(member.id)).toEqual([]);
    expect(await whoIsSignedIn()).toEqual(NOBODY);
  });

  it("for every guard, when somebody suspends the member in SQL and the session row stays", async () => {
    const member = await createMember();
    await signIn(member);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: member.id });

    await prisma.$executeRaw`UPDATE "users" SET "status" = 'SUSPENDED' WHERE "id" = ${member.id}`;

    expect(await sessionsOf(member.id)).toHaveLength(1);
    expect(await whoIsSignedIn()).toEqual({ session: member.id, verified: undefined });
  });
});

describe("accepting an invitation, on Postgres", () => {
  it("writes the password to both places, and the person can then sign in", async () => {
    const invitee = await createInvitee();
    const passwordHash = await hashPassword(PASSWORD);

    const activated = await activateInvitedMember({ ...invitee, passwordHash });

    expect(activated).toMatchObject({ id: invitee.userId, status: "ACTIVE", hasPendingInvite: false });
    const row = await memberRow(invitee.userId);
    expect(row).toMatchObject({ status: "ACTIVE", passwordHash, inviteTokenHash: null, inviteTokenExpiresAt: null });
    expect(row.accounts).toMatchObject([
      { providerId: "credential", accountId: invitee.userId, password: passwordHash },
    ]);
    await signIn(invitee);
    expect(await whoIsSignedIn()).toEqual({ session: invitee.userId, verified: invitee.userId });
  });

  it("replaces the password of a sign-in row that is already there", async () => {
    const invitee = await createInvitee();
    const { userId } = invitee;
    await prisma.authAccount.create({
      data: { userId, accountId: userId, providerId: "credential", password: await hashPassword(OTHER_PASSWORD) },
    });

    expect(await activateInvitedMember({ ...invitee, passwordHash: await hashPassword(PASSWORD) })).not.toBeNull();

    expect((await memberRow(userId)).accounts).toHaveLength(1);
    await signIn(invitee);
  });

  it("is one write: when the sign-in row cannot be written, the invitation is still open", async () => {
    const invitee = await createInvitee();
    const { userId } = invitee;
    const before = await memberRow(userId);
    // Takes the id the activation gives its row.
    const inTheWay = await prisma.authAccount.create({
      data: { id: `cred_${userId}`, userId, accountId: userId, providerId: "probe" },
    });
    const input = { ...invitee, passwordHash: await hashPassword(PASSWORD) };

    await expect(activateInvitedMember(input)).rejects.toMatchObject({ code: "P2002" });

    expect(await memberRow(userId)).toEqual({ ...before, accounts: [inTheWay] });
    await prisma.authAccount.delete({ where: { id: inTheWay.id } });
    expect(await activateInvitedMember(input)).not.toBeNull();
  });

  it("works once: a second acceptance of the same link changes nothing", async () => {
    const invitee = await createInvitee();
    expect(await activateInvitedMember({ ...invitee, passwordHash: await hashPassword(PASSWORD) })).not.toBeNull();
    const before = await memberRow(invitee.userId);

    const second = await activateInvitedMember({ ...invitee, passwordHash: await hashPassword(OTHER_PASSWORD) });

    expect(second).toBeNull();
    expect(await memberRow(invitee.userId)).toEqual(before);
    expect((await loginAction({ email: invitee.email, password: OTHER_PASSWORD })).success).toBe(false);
    await signIn(invitee);
  });

  it("does not accept a link that was replaced after it was checked", async () => {
    const invitee = await createInvitee();
    await reissueInvite(invitee.userId);
    const before = await memberRow(invitee.userId);

    const activated = await activateInvitedMember({ ...invitee, passwordHash: await hashPassword(PASSWORD) });

    expect(activated).toBeNull();
    expect(await memberRow(invitee.userId)).toEqual(before);
    expect(before.status).toBe("INVITED");
  });

  it("does not undo a suspension made after the link was checked", async () => {
    const invitee = await createInvitee();
    await updateMemberStatusRecord(invitee.userId, USER_STATUSES.SUSPENDED);
    const before = await memberRow(invitee.userId);

    const activated = await activateInvitedMember({ ...invitee, passwordHash: await hashPassword(PASSWORD) });

    expect(activated).toBeNull();
    expect(await memberRow(invitee.userId)).toEqual(before);
    expect(before).toMatchObject({ status: "SUSPENDED", accounts: [] });
  });

  it("does not undo a suspension that is being written at the same moment", async () => {
    const invitee = await createInvitee();
    const passwordHash = await hashPassword(PASSWORD);
    let commit = () => {};
    let suspension: Promise<unknown> = Promise.resolve();
    // Resolves with the member's row changed and locked, and nothing committed.
    await new Promise<void>((written, failed) => {
      suspension = prisma.$transaction(
        async (tx) => {
          await tx.user.update({ where: { id: invitee.userId }, data: { status: "SUSPENDED" } });
          const mayCommit = new Promise<void>((resolve) => (commit = resolve));
          written();
          await mayCommit;
        },
        { timeout: 20_000 }
      );
      suspension.catch(failed);
    });

    const activation = activateInvitedMember({ ...invitee, passwordHash });
    await expect.poll(countBlockedWrites, { timeout: 10_000 }).toBe(1);
    commit();
    await suspension;

    expect(await activation).toBeNull();
    expect(await memberRow(invitee.userId)).toMatchObject({ status: "SUSPENDED", accounts: [] });
  });
});

/** Statements in this database waiting for a row somebody else has locked. */
async function countBlockedWrites(): Promise<number> {
  const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
    SELECT count(*)::int AS blocked FROM pg_stat_activity
     WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return blocked;
}

describe("the members a database already holds", () => {
  it("lets the seeded Super Admin in: a copy of the rows the seed wrote signs in", async () => {
    const seeded = await prisma.user.findMany({
      where: { email: { in: INITIAL_STAFF_USERS.map((user) => user.email) } },
      select: { id: true, email: true, role: true, passwordHash: true, accounts: true },
    });
    expect(seeded, "Seed the database first: npm run db:seed:local").toHaveLength(INITIAL_STAFF_USERS.length);
    for (const { id, passwordHash, accounts } of seeded) {
      expect(accounts).toMatchObject([{ providerId: "credential", accountId: id, password: passwordHash }]);
    }

    // A copy, because signing the seeded account in would write to it.
    const admin = seeded.find((user) => user.email === "admin@hopeforstrays.org")!;
    const { id, email } = probeIdentity();
    await prisma.user.create({
      data: {
        id,
        email,
        name: "Probe Copy",
        role: admin.role,
        passwordHash: admin.passwordHash,
        accounts: { create: { accountId: id, providerId: "credential", password: admin.accounts[0].password } },
      },
    });
    expect(await startSession(email, "admin123")).toMatchObject({ ok: true, user: { id, role: "SUPER_ADMIN" } });
  });

  it("gives a member without a sign-in row one that opens with the password they have", async () => {
    // As every member was before this build: a password in `users` and nowhere else.
    const member = await createMember();
    await prisma.authAccount.deleteMany({ where: { userId: member.id } });
    expect((await loginAction({ email: member.email, password: PASSWORD })).success).toBe(false);
    expect(await backfillProblems()).toEqual([{ email: member.email, status: "ACTIVE", problem: "no sign-in row" }]);

    // Runs over the whole table, as in production. It only adds missing rows.
    await prisma.$executeRawUnsafe(manualSql("backfill.sql"));

    expect(await backfillProblems()).toEqual([]);
    await signIn(member);
  });
});

function manualSql(name: string): string {
  return readFileSync(new URL(`../../../prisma/migrations/manual/20261223_better_auth/${name}`, import.meta.url), "utf8");
}

/** What verify-backfill.sql says about this file's members. */
async function backfillProblems(): Promise<unknown[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{ email: string }>>(manualSql("verify-backfill.sql"));
  return rows.filter((row) => row.email.endsWith(`@${PROBE_DOMAIN}`));
}
