import { prisma } from "@/lib/server/prisma";
import { orNullIfMissing } from "@/lib/persistenceMode";
import { generateSecureToken, hashPassword, verifyPassword } from "@/lib/security/crypto";
import {
  USER_STATUSES,
  normalizeRole,
  type CanonicalRole,
  type UserStatus,
} from "@/lib/security/permissions";
import {
  ACCESS_REQUEST_RETENTION_DAYS,
  INVITE_TTL_HOURS,
  type MemberAuthState,
  type MemberRecord,
} from "@/lib/domain/member";

// Re-exported so callers already importing these from the store keep working;
// the shapes themselves live in the domain layer so client components can use
// them without importing the repository (LAYERS.md §L-B2).
export { INVITE_TTL_HOURS };
export type { MemberRecord };

/**
 * Data access for staff member administration.
 *
 * Kept separate from `auth.ts`, which signs members in and has an in-memory store
 * of demo accounts. Member administration is a real privileged operation, so it
 * talks to Postgres only and surfaces failures instead of silently succeeding
 * against a process-local map.
 */

interface RawMember {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  lastLoginAt: Date | null;
  invitedBy: string | null;
  inviteTokenHash: string | null;
  inviteTokenExpiresAt: Date | null;
  accessRequestExpiresAt: Date | null;
  accessRequestNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const MEMBER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  status: true,
  lastLoginAt: true,
  invitedBy: true,
  inviteTokenHash: true,
  inviteTokenExpiresAt: true,
  accessRequestExpiresAt: true,
  accessRequestNote: true,
  createdAt: true,
  updatedAt: true,
} as const;

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

/** Projects a database row to the shape the admin UI consumes. */
function toMemberRecord(row: RawMember): MemberRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: normalizeRole(row.role),
    status: (row.status as UserStatus) ?? USER_STATUSES.ACTIVE,
    lastLoginAt: toIso(row.lastLoginAt),
    invitedBy: row.invitedBy,
    // The hash itself never leaves this module.
    hasPendingInvite: Boolean(row.inviteTokenHash),
    inviteExpiresAt: toIso(row.inviteTokenExpiresAt),
    accessRequestExpiresAt: toIso(row.accessRequestExpiresAt),
    accessRequestNote: row.accessRequestNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The live role and status of one account, or null when no row exists.
 *
 * Exists so `security/dal.ts` can refresh a session without importing Prisma:
 * only the repository layer may reach the client (LAYERS.md §L-B2), and the
 * DAL is policy, not access.
 */
export async function findMemberAuthStateById(id: string): Promise<MemberAuthState | null> {
  return prisma.user.findUnique({
    where: { id },
    select: { role: true, status: true, name: true, email: true },
  });
}

/** All staff accounts, newest first. */
export async function listMemberRecords(): Promise<MemberRecord[]> {
  const rows = await prisma.user.findMany({
    select: MEMBER_SELECT,
    orderBy: { createdAt: "desc" },
  });
  return (rows as unknown as RawMember[]).map(toMemberRecord);
}

export async function findMemberById(id: string): Promise<MemberRecord | null> {
  const row = await prisma.user.findUnique({ where: { id }, select: MEMBER_SELECT });
  return row ? toMemberRecord(row as unknown as RawMember) : null;
}

export async function findMemberByEmail(email: string): Promise<MemberRecord | null> {
  const row = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: MEMBER_SELECT,
  });
  return row ? toMemberRecord(row as unknown as RawMember) : null;
}

/** Number of ACTIVE super admins; used to block the last-admin lockout. */
export async function countActiveSuperAdmins(): Promise<number> {
  return prisma.user.count({
    where: {
      status: USER_STATUSES.ACTIVE,
      // Legacy ADMIN rows normalise to SUPER_ADMIN, so both must count.
      role: { in: ["SUPER_ADMIN", "ADMIN"] },
    },
  });
}

export interface IssuedInvite {
  member: MemberRecord;
  /** Raw token. Emailed once, never persisted, never logged. */
  token: string;
  expiresAt: Date;
}

/**
 * Creates an INVITED member holding a hashed, expiring invitation token.
 *
 * The account is given an unusable random password hash so that the row cannot
 * be authenticated against until the invitation is redeemed.
 */
export async function createInvitedMember(input: {
  email: string;
  name: string;
  role: CanonicalRole;
  invitedBy: string;
}): Promise<IssuedInvite> {
  const token = generateSecureToken();
  const inviteTokenHash = await hashPassword(token);
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);
  const unusablePassword = await unusablePasswordHash();

  const row = await prisma.user.create({
    data: {
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      role: input.role,
      status: USER_STATUSES.INVITED,
      invitedBy: input.invitedBy,
      passwordHash: unusablePassword,
      inviteTokenHash,
      inviteTokenExpiresAt: expiresAt,
    },
    select: MEMBER_SELECT,
  });

  return { member: toMemberRecord(row as unknown as RawMember), token, expiresAt };
}

// ── Access requests (#322) ────────────────────────────────────────────────
//
// A request is a `users` row with status PENDING and an unusable password, so it can never
// authenticate. Approval turns it into an ordinary INVITED member — the invitation link is
// what proves the requester owns the address. Every transition below is one conditional write.
// A second administrator acting at once, a decision on a request that has just lapsed, and a
// decision made from a page loaded before the requester renewed the request all change nothing.
// The decision writes return `null` for these, and never overwrite each other.
//
// The decisions are single `update` statements that filter on more than the id and return the
// row, so a write that committed always hands back its result. A separate read afterwards could
// fail after the write had landed: the caller would report a failure for a decision that had
// happened, with no invitation sent and no audit entry.

/** An unusable password hash: a request or an invitation must never authenticate. */
export async function unusablePasswordHash(): Promise<string> {
  return hashPassword(generateSecureToken(48));
}

/** Addresses of every ACTIVE Super Admin (legacy ADMIN rows included): who approves requests. */
export async function listActiveSuperAdminEmails(): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { status: USER_STATUSES.ACTIVE, role: { in: ["SUPER_ADMIN", "ADMIN"] } },
    select: { email: true },
  });
  return rows.map((row) => row.email);
}

/** PENDING requests that have not lapsed. */
export async function countLiveAccessRequests(now: Date = new Date()): Promise<number> {
  return prisma.user.count({
    where: { status: USER_STATUSES.PENDING, accessRequestExpiresAt: { gt: now } },
  });
}

/**
 * Records a new access request. Throws Prisma's P2002 when the email already has a row,
 * including one inserted by a concurrent request for the same address.
 */
export async function createAccessRequest(input: {
  email: string;
  name: string;
  note: string | null;
  passwordHash: string;
  expiresAt: Date;
}): Promise<MemberRecord> {
  const row = await prisma.user.create({
    data: {
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      role: "STAFF",
      status: USER_STATUSES.PENDING,
      passwordHash: input.passwordHash,
      accessRequestExpiresAt: input.expiresAt,
      accessRequestNote: input.note,
    },
    select: MEMBER_SELECT,
  });
  return toMemberRecord(row as unknown as RawMember);
}

/**
 * Renews a request that lapsed without review: the requester asked again. Only a PENDING
 * row past its expiry qualifies, so a live request, a rejected one and every real account
 * are left alone. Returns whether a row was renewed.
 */
export async function renewLapsedAccessRequest(input: {
  email: string;
  name: string;
  note: string | null;
  expiresAt: Date;
  now?: Date;
}): Promise<boolean> {
  const { count } = await prisma.user.updateMany({
    where: {
      email: input.email.trim().toLowerCase(),
      status: USER_STATUSES.PENDING,
      accessRequestExpiresAt: { lte: input.now ?? new Date() },
    },
    data: {
      name: input.name.trim(),
      accessRequestNote: input.note,
      accessRequestExpiresAt: input.expiresAt,
    },
  });
  return count === 1;
}

/**
 * Turns an access request into an invitation, with a fresh token, in one conditional write.
 *
 * `mode: "approve"` accepts only a live PENDING request (the Approve button), and only the
 * version of it the approver saw: `expectedExpiresAt` is the expiry their page showed, and a
 * renewal moves it.
 * `mode: "invite"` also accepts a lapsed PENDING or a REJECTED row, at any expiry (the Invite
 * dialog, used on an address that once asked), and may rename the member.
 *
 * Returns null when the row no longer qualifies: already handled by someone else, lapsed,
 * renewed since the page loaded, deleted as too old, or not a request at all.
 */
export async function inviteFromAccessRequest(
  input: {
    userId: string;
    role: CanonicalRole;
    invitedBy: string;
    name?: string;
    now?: Date;
  } & ({ mode: "approve"; expectedExpiresAt: Date } | { mode: "invite" })
): Promise<IssuedInvite | null> {
  const now = input.now ?? new Date();
  const token = generateSecureToken();
  const inviteTokenHash = await hashPassword(token);
  const expiresAt = new Date(now.getTime() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  const where =
    input.mode === "approve"
      ? {
          id: input.userId,
          status: USER_STATUSES.PENDING,
          // Both hold: the version the approver saw, and still live.
          accessRequestExpiresAt: { equals: input.expectedExpiresAt, gt: now },
        }
      : {
          id: input.userId,
          status: { in: [USER_STATUSES.PENDING, USER_STATUSES.REJECTED] },
        };

  const row = await orNullIfMissing(() =>
    prisma.user.update({
      where,
      data: {
        status: USER_STATUSES.INVITED,
        role: input.role,
        invitedBy: input.invitedBy,
        ...(input.name ? { name: input.name.trim() } : {}),
        inviteTokenHash,
        inviteTokenExpiresAt: expiresAt,
        accessRequestExpiresAt: null,
        accessRequestNote: null,
      },
      select: MEMBER_SELECT,
    })
  );
  if (!row) return null;
  return { member: toMemberRecord(row as unknown as RawMember), token, expiresAt };
}

/**
 * Declines a PENDING request, lapsed or not, if it is still the version the administrator saw:
 * `expectedExpiresAt` is the expiry their page showed, and a renewal moves it. The row is kept,
 * note included, until `deleteExpiredAccessRequests` takes it; who declined it and when is in the
 * audit log. Returns null when the row is no longer PENDING or was renewed since the page loaded.
 */
export async function rejectAccessRequestRecord(
  userId: string,
  expectedExpiresAt: Date
): Promise<MemberRecord | null> {
  const row = await orNullIfMissing(() =>
    prisma.user.update({
      where: {
        id: userId,
        status: USER_STATUSES.PENDING,
        accessRequestExpiresAt: { equals: expectedExpiresAt },
      },
      data: { status: USER_STATUSES.REJECTED, accessRequestExpiresAt: null },
      select: MEMBER_SELECT,
    })
  );
  return row ? toMemberRecord(row as unknown as RawMember) : null;
}

/**
 * Deletes every access request that lapsed, or was declined, more than
 * ACCESS_REQUEST_RETENTION_DAYS ago (#346). The rows are gone for good.
 *
 * `users` also holds every staff account. The status in each half keeps those out of reach: only a
 * request is ever PENDING or REJECTED, and no code turns an account back into one. A status typed by
 * hand in SQL could, and leaves the account's old `updatedAt` in place, so a row that has ever signed
 * in or been invited is skipped too. A request has done neither.
 *
 * Declining is the last write a request gets, so its `updatedAt` is when that happened.
 *
 * One conditional statement: a request that is renewed or invited while this runs no longer matches.
 *
 * ceiling: a person who asks again in the instant their old request is deleted can be told it was
 * received when it was not. `requestAccessAction` found the row, then had none to renew.
 */
export async function deleteExpiredAccessRequests(): Promise<void> {
  const cutoff = new Date(Date.now() - ACCESS_REQUEST_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.user.deleteMany({
    where: {
      lastLoginAt: null,
      invitedBy: null,
      OR: [
        { status: USER_STATUSES.PENDING, accessRequestExpiresAt: { lt: cutoff } },
        { status: USER_STATUSES.REJECTED, updatedAt: { lt: cutoff } },
      ],
    },
  });
}

/** Mints a fresh token for an existing INVITED member, invalidating the old one. */
export async function reissueInvite(userId: string): Promise<IssuedInvite> {
  const token = generateSecureToken();
  const inviteTokenHash = await hashPassword(token);
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  const row = await prisma.user.update({
    where: { id: userId },
    data: { inviteTokenHash, inviteTokenExpiresAt: expiresAt },
    select: MEMBER_SELECT,
  });

  return { member: toMemberRecord(row as unknown as RawMember), token, expiresAt };
}

export async function updateMemberRoleRecord(
  userId: string,
  role: CanonicalRole
): Promise<MemberRecord> {
  const row = await prisma.user.update({
    where: { id: userId },
    data: { role },
    select: MEMBER_SELECT,
  });
  return toMemberRecord(row as unknown as RawMember);
}

/**
 * Sets a member's status.
 *
 * Suspending clears any outstanding invitation token so a suspended invitee
 * cannot redeem a link that was already in their inbox.
 *
 * Every session of theirs ends in the same write. Reactivating ends them too: a sign-in that checked
 * the status just before a suspension can write its session just after it, and that session would
 * work again.
 */
export async function updateMemberStatusRecord(
  userId: string,
  status: UserStatus
): Promise<MemberRecord> {
  const row = await prisma.user.update({
    where: { id: userId },
    data: {
      status,
      sessions: { deleteMany: {} },
      ...(status === USER_STATUSES.SUSPENDED ? { inviteTokenHash: null, inviteTokenExpiresAt: null } : {}),
    },
    select: MEMBER_SELECT,
  });
  return toMemberRecord(row as unknown as RawMember);
}

/** Stamps a successful sign-in. Best-effort: never blocks the login itself. */
export async function recordLogin(userId: string): Promise<void> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
      select: { id: true },
    });
  } catch {
    // Demo/in-memory accounts have no row, and a login must not fail because
    // the telemetry write did.
  }
}

/**
 * The single message shown for every failed redemption.
 *
 * `acceptInvitation` is unauthenticated, so distinct per-cause messages would
 * let anyone probe an email address and learn from the wording whether it has
 * a staff account, whether that account is still pending, and whether its
 * invitation is live. The specific `reason` below is for the audit log only —
 * never return it to the caller.
 */
export const INVITE_REDEMPTION_FAILED_MESSAGE =
  "This invitation link is not valid. It may have expired, already been used, " +
  "or been replaced by a newer one. Ask an administrator to send a new invitation.";

/**
 * Verifies a raw invitation token against the named account.
 *
 * Scoped by email rather than searched by token, because only the scrypt hash
 * is stored and hashes are not reversible or indexable.
 *
 * `reason` is diagnostic and MUST NOT be surfaced to an unauthenticated
 * caller; see INVITE_REDEMPTION_FAILED_MESSAGE.
 */
export async function verifyInviteToken(
  email: string,
  token: string
): Promise<{ ok: true; member: MemberRecord; inviteTokenHash: string } | { ok: false; reason: string }> {
  const row = (await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: MEMBER_SELECT,
  })) as unknown as RawMember | null;

  if (!row || !row.inviteTokenHash || !row.inviteTokenExpiresAt) {
    return { ok: false, reason: "No pending invitation for this address." };
  }
  if (row.status !== USER_STATUSES.INVITED) {
    return { ok: false, reason: `Account status is ${row.status}, not INVITED.` };
  }
  if (row.inviteTokenExpiresAt.getTime() < Date.now()) {
    return { ok: false, reason: "Invitation token expired." };
  }
  if (!(await verifyPassword(token, row.inviteTokenHash))) {
    return { ok: false, reason: "Invitation token did not match the stored hash." };
  }

  return { ok: true, member: toMemberRecord(row), inviteTokenHash: row.inviteTokenHash };
}

/**
 * Redeems an invitation: sets the chosen password, activates, burns the token.
 *
 * The password goes to two places in one write: `auth_accounts`, which sign-in reads, and
 * `users.passwordHash`, which the build before Better Auth reads after a rollback. The second goes
 * away with step 5 of `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`. An upsert, so a sign-in row that
 * is already there cannot stop somebody accepting.
 *
 * Returns null, and changes nothing, unless the member is still INVITED on the token
 * `verifyInviteToken` checked. Two password hashes are computed in between, long enough for a
 * suspension or a second redemption.
 */
export async function activateInvitedMember(input: {
  userId: string;
  inviteTokenHash: string;
  passwordHash: string;
}): Promise<MemberRecord | null> {
  const { userId, inviteTokenHash, passwordHash } = input;
  const row = await orNullIfMissing(() =>
    prisma.user.update({
      where: { id: userId, status: USER_STATUSES.INVITED, inviteTokenHash },
      data: {
        passwordHash,
        status: USER_STATUSES.ACTIVE,
        inviteTokenHash: null,
        inviteTokenExpiresAt: null,
        lastLoginAt: new Date(),
        accounts: {
          upsert: {
            where: { providerId_accountId: { providerId: "credential", accountId: userId } },
            update: { password: passwordHash },
            create: {
              id: `cred_${userId}`,
              accountId: userId,
              providerId: "credential",
              password: passwordHash,
            },
          },
        },
      },
      select: MEMBER_SELECT,
    })
  );
  return row ? toMemberRecord(row as unknown as RawMember) : null;
}
