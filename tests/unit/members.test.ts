import { describe, it, expect, beforeEach, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { hashPassword, verifyPassword } from "@/lib/security/crypto";
import { getCurrentSession, startSession } from "@/lib/security/session";
import {
  CANONICAL_ROLES,
  ROLES,
  ROLE_LABELS,
  type CanonicalRole,
  type Role,
  type UserStatus,
} from "@/lib/security/permissions";
import { STAFF_SESSION_COOKIE_NAME, getStaffAuth } from "@/lib/server/auth";
import {
  INVITE_REDEMPTION_FAILED_MESSAGE,
  createInvitedMember,
  inviteFromAccessRequest,
  rejectAccessRequestRecord,
  renewLapsedAccessRequest,
  updateMemberRoleRecord,
  updateMemberStatusRecord,
  type IssuedInvite,
} from "@/lib/server/memberStore";
import { sendStaffInvitationEmail } from "@/lib/email";
import { mockCookieStore } from "../setup/nextMocks";
import { addAccount, signInAs as signInAsIdentity, signOut } from "../setup/authSession";

/**
 * Integration test for the member administration guard chain.
 *
 * Only the outermost edges are mocked — cookies, Postgres, outbound email and
 * cache revalidation. The sessions, role normalisation, permission matrix, DAL
 * status re-check and action logic all run for real, so a hole in any of them
 * surfaces here.
 *
 * Two stores, then: the fake Prisma below holds the members, and with no
 * DATABASE_URL the sessions and sign-in passwords live in the in-memory store of
 * `src/lib/server/auth.ts`.
 */

interface FakeUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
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

/** A row of `auth_accounts`: the password sign-in reads. */
interface FakeAccount {
  id: string;
  userId: string;
  accountId: string;
  providerId: string;
  password: string;
}

const h = vi.hoisted(() => ({
  users: [] as FakeUser[],
  /** The tables a nested write on `users` reaches. */
  accounts: [] as FakeAccount[],
  sessions: [] as { token: string; userId: string }[],
  /** The arguments of every `user.update` that changed a row, in order. */
  updates: [] as { where: Record<string, unknown>; data: Record<string, unknown> }[],
  /** Runs once, as the next `user.update` arrives: someone else's write that landed just before it. */
  beforeNextUpdate: { value: null as (() => void) | null },
  auditLogs: [] as Record<string, unknown>[],
  sentInvites: [] as { email: string; token: string; roleLabel: string }[],
  emailShouldFail: { value: false },
  /** When set, the next database read/write throws it. */
  dbError: { value: null as unknown },
  /** When set, every read of the member projection (MEMBER_SELECT) fails; the DAL's own read still works. */
  failMemberReads: { value: false },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/email", () => ({
  sendStaffInvitationEmail: vi.fn(async (invite: { email: string; token: string; roleLabel: string }) => {
    if (h.emailShouldFail.value) {
      return { success: false, error: "Resend rejected the message" };
    }
    h.sentInvites.push({
      email: invite.email,
      token: invite.token,
      roleLabel: invite.roleLabel,
    });
    return { success: true, messageId: "test-message-id" };
  }),
}));

// Passthrough spies: the real repository still runs against the fake client below, so every
// state assertion stays honest, while a test can see which write an action chose and can make
// one call lose a race (`mockResolvedValueOnce(null)`). Reset in each access-request block;
// in Vitest 4 `mockReset` restores the passthrough.
vi.mock("@/lib/server/memberStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/memberStore")>();
  return {
    ...actual,
    createInvitedMember: vi.fn(actual.createInvitedMember),
    inviteFromAccessRequest: vi.fn(actual.inviteFromAccessRequest),
    rejectAccessRequestRecord: vi.fn(actual.rejectAccessRequestRecord),
    updateMemberRoleRecord: vi.fn(actual.updateMemberRoleRecord),
    updateMemberStatusRecord: vi.fn(actual.updateMemberStatusRecord),
  };
});

vi.mock("@/lib/server/prisma", () => {
  function project(user: FakeUser) {
    return { ...user };
  }

  // A clause this fake does not understand throws rather than matching everything: a silently
  // ignored condition would make a conditional write look unconditional.
  const SUPPORTED_WHERE_KEYS = new Set([
    "id",
    "email",
    "status",
    "role",
    "accessRequestExpiresAt",
    "inviteTokenHash",
  ]);

  function matchesStatus(clause: unknown, status: string): boolean {
    if (typeof clause === "string") return status === clause;
    const { in: allowed } = clause as { in?: string[] };
    if (!allowed) throw new Error(`fake prisma: unsupported status clause ${JSON.stringify(clause)}`);
    return allowed.includes(status);
  }

  function matchesExpiry(clause: unknown, expiresAt: Date | null): boolean {
    if (clause === null || clause instanceof Date || typeof clause !== "object") {
      throw new Error(`fake prisma: unsupported expiry clause ${JSON.stringify(clause)}`);
    }
    const { equals, gt, lte, ...rest } = clause as { equals?: Date | null; gt?: Date; lte?: Date };
    if (
      Object.keys(rest).length > 0 ||
      (equals === undefined && gt === undefined && lte === undefined) ||
      (equals !== undefined && equals !== null && !(equals instanceof Date))
    ) {
      throw new Error(`fake prisma: unsupported expiry clause ${JSON.stringify(clause)}`);
    }
    // As in SQL, a NULL column satisfies no comparison; only Prisma's `equals: null` (IS NULL)
    // matches it, and then only with no other comparison beside it.
    if (expiresAt === null) return equals === null && gt === undefined && lte === undefined;
    if (equals === null) return false;
    if (equals !== undefined && expiresAt.getTime() !== equals.getTime()) return false;
    if (gt !== undefined && !(expiresAt.getTime() > gt.getTime())) return false;
    if (lte !== undefined && !(expiresAt.getTime() <= lte.getTime())) return false;
    return true;
  }

  function match(where: Record<string, unknown>, user: FakeUser): boolean {
    for (const key of Object.keys(where)) {
      if (!SUPPORTED_WHERE_KEYS.has(key)) throw new Error(`fake prisma: unsupported where key ${key}`);
    }
    if (where.id !== undefined && user.id !== where.id) return false;
    if (where.email !== undefined && user.email !== where.email) return false;
    if (where.status !== undefined && !matchesStatus(where.status, user.status)) return false;
    if (where.inviteTokenHash !== undefined) {
      if (typeof where.inviteTokenHash !== "string") {
        throw new Error(`fake prisma: unsupported token clause ${JSON.stringify(where.inviteTokenHash)}`);
      }
      if (user.inviteTokenHash !== where.inviteTokenHash) return false;
    }
    if (
      where.accessRequestExpiresAt !== undefined &&
      !matchesExpiry(where.accessRequestExpiresAt, user.accessRequestExpiresAt)
    ) {
      return false;
    }
    if (where.role !== undefined) {
      const roleClause = where.role as { in?: string[] } | string;
      if (typeof roleClause === "string") {
        if (user.role !== roleClause) return false;
      } else if (roleClause.in && !roleClause.in.includes(user.role)) {
        return false;
      }
    }
    return true;
  }

  interface NestedWrites {
    accounts?: {
      upsert?: {
        where: { providerId_accountId: { providerId: string; accountId: string } };
        update: Partial<FakeAccount>;
        create: Omit<FakeAccount, "userId">;
      };
    };
    sessions?: { deleteMany?: Record<string, never> };
  }

  /**
   * Writes `data` as one statement: the columns on the row, and the nested writes this app uses on
   * the tables they name. Any other nested write throws, as an unknown clause above does.
   */
  function write(user: FakeUser, data: Record<string, unknown>) {
    const { accounts, sessions, ...columns } = data as NestedWrites & Record<string, unknown>;
    const unsupported = [
      ...Object.entries(columns).filter(([, v]) => v !== null && typeof v === "object" && !(v instanceof Date)),
      ...Object.entries(accounts ?? {}).filter(([operation]) => operation !== "upsert"),
      ...Object.entries(sessions ?? {}).filter(([o, v]) => o !== "deleteMany" || Object.keys(v).length > 0),
    ];
    if (unsupported.length > 0) throw new Error(`fake prisma: unsupported write ${JSON.stringify(unsupported)}`);

    Object.assign(user, columns, { updatedAt: new Date() });

    if (sessions?.deleteMany) {
      const others = h.sessions.filter((session) => session.userId !== user.id);
      h.sessions.splice(0, h.sessions.length, ...others);
    }
    if (accounts?.upsert) {
      const { where, update, create } = accounts.upsert;
      const { providerId, accountId } = where.providerId_accountId;
      const existing = h.accounts.find(
        (row) => row.userId === user.id && row.providerId === providerId && row.accountId === accountId
      );
      if (existing) Object.assign(existing, update);
      else h.accounts.push({ ...create, userId: user.id });
    }
  }

  return {
    prisma: {
      user: {
        findUnique: async ({
          where,
          select,
        }: {
          where: Record<string, unknown>;
          select?: Record<string, unknown>;
        }) => {
          if (h.failMemberReads.value && select && "inviteTokenHash" in select) {
            throw new Error("Connection terminated unexpectedly");
          }
          const found = h.users.find((u) => match(where, u));
          return found ? project(found) : null;
        },
        findMany: async () => {
          if (h.dbError.value) throw h.dbError.value;
          return [...h.users]
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map(project);
        },
        count: async ({ where }: { where: Record<string, unknown> }) =>
          h.users.filter((u) => match(where, u)).length,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          if (h.dbError.value) throw h.dbError.value;
          if (h.users.some((u) => u.email === data.email)) {
            throw new Error("Unique constraint failed on the fields: (`email`)");
          }
          const now = new Date();
          const user: FakeUser = {
            id: `usr-${h.users.length + 1}-${Math.random().toString(36).slice(2, 7)}`,
            email: data.email as string,
            name: data.name as string,
            passwordHash: data.passwordHash as string,
            role: (data.role as string) ?? "STAFF",
            status: (data.status as string) ?? "ACTIVE",
            lastLoginAt: null,
            invitedBy: (data.invitedBy as string) ?? null,
            inviteTokenHash: (data.inviteTokenHash as string) ?? null,
            inviteTokenExpiresAt: (data.inviteTokenExpiresAt as Date) ?? null,
            accessRequestExpiresAt: (data.accessRequestExpiresAt as Date) ?? null,
            accessRequestNote: (data.accessRequestNote as string) ?? null,
            createdAt: now,
            updatedAt: now,
          };
          h.users.push(user);
          return project(user);
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          if (h.dbError.value) throw h.dbError.value;
          const hits = h.users.filter((u) => match(where, u));
          for (const user of hits) write(user, data);
          return { count: hits.length };
        },
        update: async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          const race = h.beforeNextUpdate.value;
          h.beforeNextUpdate.value = null;
          race?.();

          // Like Prisma's `update`, which accepts filters beside the unique id and raises P2025
          // when the row they describe does not exist.
          const user = h.users.find((u) => match(where, u));
          if (!user) {
            throw Object.assign(new Error("No record was found for an update."), { code: "P2025" });
          }
          write(user, data);
          h.updates.push({ where, data });
          return project(user);
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          h.auditLogs.push(data);
          return data;
        },
        findMany: async () => [],
      },
    },
  };
});

import {
  acceptInvitation,
  approveAccessRequest,
  inviteMember,
  listMembers,
  rejectAccessRequest,
  resendInvitation,
  toggleMemberStatus,
  updateMemberRole,
} from "@/actions/members";

function addUser(overrides: Partial<FakeUser> & { id: string; email: string }): FakeUser {
  const now = new Date();
  const user: FakeUser = {
    name: "Test User",
    passwordHash: "salt:hash",
    role: ROLES.STAFF,
    status: "ACTIVE",
    lastLoginAt: null,
    invitedBy: null,
    inviteTokenHash: null,
    inviteTokenExpiresAt: null,
    accessRequestExpiresAt: null,
    accessRequestNote: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as FakeUser;
  h.users.push(user);
  return user;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A row the public form wrote: PENDING, STAFF, live for `expiresInMs` (negative = lapsed). */
function addAccessRequest(
  overrides: Partial<FakeUser> & { id: string; email: string },
  expiresInMs = 7 * DAY_MS
): FakeUser {
  return addUser({
    name: "Aisyah Rahman",
    status: "PENDING",
    role: ROLES.STAFF,
    accessRequestExpiresAt: new Date(Date.now() + expiresInMs),
    accessRequestNote: "I walk the dogs on Saturdays.",
    ...overrides,
  });
}

/** A request's expiry as the Members page receives it: the MemberRecord's ISO string. */
function seenExpiry(row: FakeUser): string {
  expect(row.accessRequestExpiresAt, "a request the page shows has an expiry").not.toBeNull();
  return row.accessRequestExpiresAt!.toISOString();
}

/** The 409 a decision answers when its write matched nothing: handled, lapsed, or renewed. */
const REQUEST_CHANGED = "This request was already handled, or it has changed. Refresh the list.";

/** Every role but SUPER_ADMIN, derived so a new role is refused by default here too. */
const NON_SUPER_ADMIN_ROLES = CANONICAL_ROLES.filter((role) => role !== ROLES.SUPER_ADMIN);

/** Clears call history and any queued `...Once` result on the repository spies and edges. */
function resetSpies() {
  for (const spy of [
    createInvitedMember,
    inviteFromAccessRequest,
    rejectAccessRequestRecord,
    updateMemberRoleRecord,
    updateMemberStatusRecord,
  ]) {
    vi.mocked(spy).mockReset();
  }
  vi.mocked(sendStaffInvitationEmail).mockClear();
  vi.mocked(revalidatePath).mockClear();
}

/** Who a member row is, to the store that keeps the sessions. */
function identityOf({ id, email, name, role }: FakeUser) {
  return { id, email, name, role: role as Role };
}

async function signInAs(user: FakeUser) {
  await signInAsIdentity(identityOf(user));
}

/** The password every invitee here chooses. */
const PASSWORD = "MyStrongPassword1";

/**
 * Lets PASSWORD sign this invitee in. Accepting an invitation writes the password through the fake
 * Prisma above, which the in-memory store that sign-in reads never sees, so it has to be there first.
 */
async function letPasswordSignIn(user: FakeUser, status?: UserStatus) {
  await addAccount({ ...identityOf(user), status, passwordHash: await hashPassword(PASSWORD) });
}

/** What the invitation page sends. */
function redemption(user: FakeUser, token: string) {
  return { email: user.email, token, password: PASSWORD, confirmPassword: PASSWORD };
}

/**
 * The one answer to every link that does not redeem. Asserted whole: a link that did redeem, and only
 * failed to sign the member in, answers `success: false` too.
 */
const LINK_REFUSED = { success: false, error: INVITE_REDEMPTION_FAILED_MESSAGE, status: 400 };

function sessionCookie(): string | undefined {
  return mockCookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value;
}

// inviteMember() is rate limited per actor id and the limiter store is
// module-scoped, so each test gets a distinct administrator rather than
// sharing one bucket across the file.
let superAdminCounter = 0;
function nextSuperAdminSeed() {
  superAdminCounter += 1;
  return {
    id: `usr-super-${superAdminCounter}`,
    email: "admin@hopeforstrays.org",
    name: "Dr. Sarah Tan",
    role: ROLES.SUPER_ADMIN,
  };
}

describe("Member administration actions", () => {
  let superAdmin: FakeUser;

  beforeEach(() => {
    h.users.length = 0;
    h.accounts.length = 0;
    h.sessions.length = 0;
    h.updates.length = 0;
    h.beforeNextUpdate.value = null;
    h.auditLogs.length = 0;
    h.sentInvites.length = 0;
    h.emailShouldFail.value = false;
    h.dbError.value = null;
    h.failMemberReads.value = false;
    superAdmin = addUser(nextSuperAdminSeed());
  });

  /* ---------------------------------------------------------------- */
  /*  Authorization boundary                                          */
  /* ---------------------------------------------------------------- */

  describe("authorization", () => {
    it("returns 401 to an unauthenticated caller", async () => {
      const res = await listMembers();
      expect(res.success).toBe(false);
      expect(res.status).toBe(401);
    });

    it.each([
      ROLES.ANIMAL_MANAGER,
      ROLES.CONTENT_EDITOR,
      ROLES.VOLUNTEER_COORDINATOR,
      ROLES.STAFF,
    ])("returns 403 to a %s for every member action", async (role) => {
      const target = addUser({ id: "usr-target", email: "target@hopeforstrays.org" });
      const actor = addUser({ id: `usr-${role}`, email: `${role}@hopeforstrays.org`, role });
      await signInAs(actor);

      const results = [
        await listMembers(),
        await inviteMember("new@hopeforstrays.org", "New Person", ROLES.STAFF),
        await updateMemberRole(target.id, ROLES.SUPER_ADMIN),
        await toggleMemberStatus(target.id, "SUSPENDED"),
        await resendInvitation(target.id),
      ];

      for (const res of results) {
        expect(res.success).toBe(false);
        expect(res.status).toBe(403);
      }

      // Nothing leaked and nothing changed.
      expect(h.sentInvites).toHaveLength(0);
      expect(target.role).toBe(ROLES.STAFF);
      expect(target.status).toBe("ACTIVE");
    });

    it("admits a SUPER_ADMIN", async () => {
      await signInAs(superAdmin);
      const res = await listMembers();
      expect(res.success).toBe(true);
      expect(res.data?.some((m) => m.email === superAdmin.email)).toBe(true);
    });

    it("admits a pre-migration ADMIN session", async () => {
      const legacy = addUser({
        id: "usr-legacy",
        email: "legacy@hopeforstrays.org",
        role: "ADMIN",
      });
      await signInAs(legacy);

      const res = await listMembers();
      expect(res.success).toBe(true);
    });

    it("rejects a suspended member whose session is still there", async () => {
      await signInAs(superAdmin);
      // Suspended by hand in SQL, which deletes no session: the member's row is the authority.
      superAdmin.status = "SUSPENDED";
      await expect(getCurrentSession()).resolves.toMatchObject({ id: superAdmin.id });

      const res = await listMembers();
      expect(res.success).toBe(false);
      expect(res.status).toBe(401);
    });

    it("applies a role downgrade made after signing in", async () => {
      await signInAs(superAdmin);
      superAdmin.role = ROLES.STAFF;

      const res = await listMembers();
      expect(res.success).toBe(false);
      expect(res.status).toBe(403);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Revalidation contract                                           */
  /* ---------------------------------------------------------------- */

  describe("route revalidation", () => {
    // The table no longer refetches after a mutation. It relies on the action
    // revalidating this route so Next re-renders it server-side and ships the
    // updated rows as a fresh prop in the same response
    // (next/dist/docs .../server-actions.md, "Revalidating data"). If these
    // calls ever disappear, the roster silently stops updating, so the
    // dependency is pinned here rather than left to a manual click-through.
    beforeEach(async () => {
      await signInAs(superAdmin);
      vi.mocked(revalidatePath).mockClear();
    });

    it("revalidates after an invite", async () => {
      await inviteMember("revalidate@hopeforstrays.org", "Revalidate Me", ROLES.STAFF);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("revalidates after a role change", async () => {
      const target = addUser({ id: "usr-rv1", email: "rv1@hopeforstrays.org" });
      await updateMemberRole(target.id, ROLES.ANIMAL_MANAGER);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("revalidates after a status change", async () => {
      const target = addUser({ id: "usr-rv2", email: "rv2@hopeforstrays.org" });
      await toggleMemberStatus(target.id, "SUSPENDED");
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("does not revalidate when the action was refused", async () => {
      const res = await updateMemberRole("usr-does-not-exist", ROLES.STAFF);
      expect(res.success).toBe(false);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Error reporting                                                 */
  /* ---------------------------------------------------------------- */

  describe("failure reporting", () => {
    beforeEach(async () => {
      await signInAs(superAdmin);
    });

    it("does not forward internal database detail to the caller", async () => {
      // Prisma messages embed schema, column names and query fragments. They
      // are useful in a server log and have no business in a browser.
      h.dbError.value = new Error(
        'Invalid `prisma.user.findMany()` invocation: column "users"."inviteTokenHash" does not exist'
      );

      const res = await listMembers();

      expect(res.success).toBe(false);
      expect(res.status).toBe(500);
      expect(res.error).toBe("Failed to load staff members.");
      expect(res.error).not.toMatch(/prisma|inviteTokenHash|column/i);
    });

    it("maps a unique-constraint race to 409 rather than 500", async () => {
      // Two administrators inviting the same address concurrently: the
      // pre-check passes for both and the loser hits the unique index.
      const conflict = Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
      });
      h.dbError.value = conflict;

      const res = await inviteMember("race@hopeforstrays.org", "Race Loser", ROLES.STAFF);

      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
      expect(res.error).toMatch(/already has a staff account/i);
      expect(res.error).not.toMatch(/constraint|P2002/i);
    });

    it("still reports authorization failures verbatim", async () => {
      // Guard errors are written for the operator and must survive.
      await signOut();
      const res = await listMembers();

      expect(res.status).toBe(401);
      expect(res.error).toMatch(/sign in/i);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Invitations                                                     */
  /* ---------------------------------------------------------------- */

  describe("inviteMember", () => {
    beforeEach(async () => {
      await signInAs(superAdmin);
    });

    it("creates an INVITED account and emails a token", async () => {
      const res = await inviteMember("nurul@hopeforstrays.org", "Nurul Aina", ROLES.ANIMAL_MANAGER);

      expect(res.success).toBe(true);
      expect(res.status).toBe(201);
      expect(res.data?.status).toBe("INVITED");
      expect(res.data?.role).toBe(ROLES.ANIMAL_MANAGER);
      expect(res.data?.invitedBy).toBe(superAdmin.id);
      expect(res.data?.hasPendingInvite).toBe(true);

      expect(h.sentInvites).toHaveLength(1);
      expect(h.sentInvites[0].email).toBe("nurul@hopeforstrays.org");
      expect(h.sentInvites[0].token.length).toBeGreaterThan(20);
    });

    it("never exposes the raw token through the action result", async () => {
      await inviteMember("nurul@hopeforstrays.org", "Nurul Aina", ROLES.STAFF);
      const created = h.users.find((u) => u.email === "nurul@hopeforstrays.org");

      // Only the hash is persisted, and it is not the token itself.
      expect(created?.inviteTokenHash).toBeTruthy();
      expect(created?.inviteTokenHash).not.toBe(h.sentInvites[0].token);
      expect(JSON.stringify(await listMembers())).not.toContain(h.sentInvites[0].token);
    });

    it("gives the invited account an unusable password until redemption", async () => {
      await inviteMember("nurul@hopeforstrays.org", "Nurul Aina", ROLES.STAFF);
      const created = h.users.find((u) => u.email === "nurul@hopeforstrays.org");
      expect(created?.passwordHash).toBeTruthy();
      expect(created?.status).toBe("INVITED");
      // Nor any password sign-in reads.
      expect(h.accounts).toEqual([]);
    });

    it("normalises the email and rejects a duplicate", async () => {
      await inviteMember("  Nurul@HopeForStrays.org ", "Nurul Aina", ROLES.STAFF);
      expect(h.users.some((u) => u.email === "nurul@hopeforstrays.org")).toBe(true);

      const dupe = await inviteMember("nurul@hopeforstrays.org", "Someone Else", ROLES.STAFF);
      expect(dupe.success).toBe(false);
      expect(dupe.status).toBe(409);
    });

    it("rejects a malformed email and a non-canonical role", async () => {
      const badEmail = await inviteMember("not-an-email", "Nurul Aina", ROLES.STAFF);
      expect(badEmail.success).toBe(false);
      expect(badEmail.status).toBe(400);

      const badRole = await inviteMember(
        "ok@hopeforstrays.org",
        "Nurul Aina",
        "ADMIN" as CanonicalRole
      );
      expect(badRole.success).toBe(false);
      expect(badRole.status).toBe(400);
    });

    it("keeps the account but reports the failure when the email bounces", async () => {
      h.emailShouldFail.value = true;
      const res = await inviteMember("bounce@hopeforstrays.org", "Bounce Test", ROLES.STAFF);

      expect(res.success).toBe(true);
      expect(res.error).toMatch(/failed to send/i);
      expect(h.users.some((u) => u.email === "bounce@hopeforstrays.org")).toBe(true);
    });

    it("writes an audit entry", async () => {
      await inviteMember("audit@hopeforstrays.org", "Audit Target", ROLES.CONTENT_EDITOR);
      const entry = h.auditLogs.find((log) => log.action === "MEMBER_INVITED");
      expect(entry).toBeDefined();
      expect(entry?.actorEmail).toBe(superAdmin.email);
      expect(entry?.targetEntity).toBe("User");
    });
  });

  describe("resendInvitation", () => {
    beforeEach(async () => {
      await signInAs(superAdmin);
    });

    it("invalidates the previous token", async () => {
      await inviteMember("nurul@hopeforstrays.org", "Nurul Aina", ROLES.STAFF);
      const invited = h.users.find((u) => u.email === "nurul@hopeforstrays.org")!;
      const firstToken = h.sentInvites[0].token;
      const firstHash = invited.inviteTokenHash;

      const res = await resendInvitation(invited.id);
      expect(res.success).toBe(true);
      expect(h.sentInvites).toHaveLength(2);
      expect(h.sentInvites[1].token).not.toBe(firstToken);
      expect(invited.inviteTokenHash).not.toBe(firstHash);

      // The superseded link must no longer redeem, and the new one must.
      await letPasswordSignIn(invited);
      await expect(acceptInvitation(redemption(invited, firstToken))).resolves.toEqual(LINK_REFUSED);
      expect(invited.status).toBe("INVITED");
      const fresh = await acceptInvitation(redemption(invited, h.sentInvites[1].token));
      expect(fresh.success).toBe(true);
    });

    it("refuses to re-invite an already active member", async () => {
      const active = addUser({ id: "usr-active", email: "active@hopeforstrays.org" });
      const res = await resendInvitation(active.id);
      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Role changes                                                    */
  /* ---------------------------------------------------------------- */

  describe("updateMemberRole", () => {
    beforeEach(async () => {
      await signInAs(superAdmin);
    });

    it("changes a role and audits the transition", async () => {
      const target = addUser({ id: "usr-t1", email: "t1@hopeforstrays.org" });

      const res = await updateMemberRole(target.id, ROLES.ANIMAL_MANAGER);
      expect(res.success).toBe(true);
      expect(res.data?.role).toBe(ROLES.ANIMAL_MANAGER);

      const entry = h.auditLogs.find((log) => log.action === "MEMBER_ROLE_CHANGED");
      expect(entry).toBeDefined();
    });

    it("blocks a Super Admin from demoting themselves", async () => {
      const res = await updateMemberRole(superAdmin.id, ROLES.STAFF);
      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
      expect(superAdmin.role).toBe(ROLES.SUPER_ADMIN);
    });

    it("leaves at least one Super Admin standing after a chain of demotions", async () => {
      const other = addUser({
        id: "usr-super-2",
        email: "super2@hopeforstrays.org",
        role: ROLES.SUPER_ADMIN,
      });
      // Two admins exist, so the second one may be demoted...
      await signInAs(other);
      const first = await updateMemberRole(superAdmin.id, ROLES.STAFF);
      expect(first.success).toBe(true);

      // ...but now `other` is the only one left and cannot demote itself.
      const second = await updateMemberRole(other.id, ROLES.STAFF);
      expect(second.success).toBe(false);
      expect(second.status).toBe(409);
    });

    it("rejects an unknown member and a deprecated role value", async () => {
      const missing = await updateMemberRole("usr-nope", ROLES.STAFF);
      expect(missing.status).toBe(404);

      const target = addUser({ id: "usr-t2", email: "t2@hopeforstrays.org" });
      const legacy = await updateMemberRole(target.id, "COORDINATOR" as CanonicalRole);
      expect(legacy.success).toBe(false);
      expect(legacy.status).toBe(400);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Status changes                                                  */
  /* ---------------------------------------------------------------- */

  describe("toggleMemberStatus", () => {
    beforeEach(async () => {
      await signInAs(superAdmin);
    });

    it("suspends and reactivates a member", async () => {
      const target = addUser({ id: "usr-s1", email: "s1@hopeforstrays.org" });

      const suspended = await toggleMemberStatus(target.id, "SUSPENDED");
      expect(suspended.success).toBe(true);
      expect(suspended.data?.status).toBe("SUSPENDED");
      expect(h.auditLogs.some((l) => l.action === "MEMBER_SUSPENDED")).toBe(true);

      const restored = await toggleMemberStatus(target.id, "ACTIVE");
      expect(restored.success).toBe(true);
      expect(restored.data?.status).toBe("ACTIVE");
      expect(h.auditLogs.some((l) => l.action === "MEMBER_REACTIVATED")).toBe(true);
    });

    // Somebody else changed it after this administrator's page was loaded.
    it("changes nothing when it reactivates a member who is already active", async () => {
      const target = addUser({ id: "usr-s4", email: "s4@hopeforstrays.org", status: "ACTIVE" });
      const session = { token: "laptop", userId: target.id };
      h.sessions.push(session);

      const res = await toggleMemberStatus(target.id, "ACTIVE");

      expect(res).toMatchObject({ success: true, data: { id: target.id, status: "ACTIVE" } });
      expect(h.sessions).toEqual([session]);
      expect(h.updates).toEqual([]);
      expect(h.auditLogs).toEqual([]);
    });

    // Reactivating too: a sign-in that raced the suspension may have left a session behind it.
    it.each([
      { from: "ACTIVE", to: "SUSPENDED" },
      { from: "SUSPENDED", to: "ACTIVE" },
      // A suspension made by hand in SQL can leave a session behind it.
      { from: "SUSPENDED", to: "SUSPENDED" },
    ] as const)("ends every session with the write that makes a member $to who was $from", async ({ from, to }) => {
      const target = addUser({ id: "usr-s3", email: "s3@hopeforstrays.org", status: from });
      const bystander = { token: "someone-else", userId: superAdmin.id };
      h.sessions.push({ token: "laptop", userId: target.id }, bystander, { token: "phone", userId: target.id });

      const res = await toggleMemberStatus(target.id, to);

      expect(res).toMatchObject({ success: true, data: { status: to } });
      expect(h.sessions).toEqual([bystander]);
      // One write, so a failure cannot leave the status changed and a session alive.
      expect(h.updates).toHaveLength(1);
      expect(h.updates[0]).toMatchObject({
        where: { id: target.id },
        data: { status: to, sessions: { deleteMany: {} } },
      });
    });

    it("blocks self-suspension", async () => {
      const res = await toggleMemberStatus(superAdmin.id, "SUSPENDED");
      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
      expect(superAdmin.status).toBe("ACTIVE");
    });

    it("leaves at least one Super Admin standing after a chain of suspensions", async () => {
      const other = addUser({
        id: "usr-super-3",
        email: "super3@hopeforstrays.org",
        role: ROLES.SUPER_ADMIN,
      });
      await signInAs(other);

      const res = await toggleMemberStatus(superAdmin.id, "SUSPENDED");
      expect(res.success).toBe(true);

      // `other` is now alone, and self-suspension is blocked regardless.
      const selfRes = await toggleMemberStatus(other.id, "SUSPENDED");
      expect(selfRes.success).toBe(false);
    });

    it("clears a pending invitation when suspending an invitee", async () => {
      await inviteMember("pending@hopeforstrays.org", "Pending Person", ROLES.STAFF);
      const invited = h.users.find((u) => u.email === "pending@hopeforstrays.org")!;
      const token = h.sentInvites[0].token;

      await toggleMemberStatus(invited.id, "SUSPENDED");
      expect(invited.inviteTokenHash).toBeNull();

      await letPasswordSignIn(invited);
      await expect(acceptInvitation(redemption(invited, token))).resolves.toEqual(LINK_REFUSED);
      expect(invited.status).toBe("SUSPENDED");
    });

    it("refuses to activate someone who never redeemed their invitation", async () => {
      await inviteMember("never@hopeforstrays.org", "Never Redeemed", ROLES.STAFF);
      const invited = h.users.find((u) => u.email === "never@hopeforstrays.org")!;

      const res = await toggleMemberStatus(invited.id, "ACTIVE");
      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
    });

    it("rejects INVITED as a hand-settable status", async () => {
      const target = addUser({ id: "usr-s2", email: "s2@hopeforstrays.org" });
      const res = await toggleMemberStatus(target.id, "INVITED");
      expect(res.success).toBe(false);
      expect(res.status).toBe(400);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Redemption                                                      */
  /* ---------------------------------------------------------------- */

  describe("acceptInvitation", () => {
    // acceptInvitation() is rate limited per email address, so each test
    // redeems a distinct invitee rather than sharing one bucket.
    let inviteeCounter = 0;
    async function issueInvite(email = `nurul${(inviteeCounter += 1)}@hopeforstrays.org`) {
      await signInAs(superAdmin);
      await inviteMember(email, "Nurul Aina", ROLES.ANIMAL_MANAGER);
      await signOut();
      const invited = h.users.find((u) => u.email === email)!;
      const sent = h.sentInvites[h.sentInvites.length - 1];
      expect(sent, "invitation email was not dispatched").toBeDefined();
      expect(sessionCookie(), "the administrator is still signed in").toBeUndefined();
      h.updates.length = 0;
      h.auditLogs.length = 0;
      return { invited, token: sent.token };
    }

    it("activates the account, signs the member in and audits it", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited);

      const res = await acceptInvitation(redemption(invited, token));

      // Whole, so nothing else about the session can be in it.
      expect(res).toEqual({
        success: true,
        status: 200,
        data: {
          id: invited.id,
          email: invited.email,
          name: "Nurul Aina",
          role: ROLES.ANIMAL_MANAGER,
          expiresAt: expect.any(Number),
        },
      });
      expect(invited.status).toBe("ACTIVE");
      expect(invited.inviteTokenHash).toBeNull();
      expect(invited.lastLoginAt).not.toBeNull();
      await expect(getCurrentSession()).resolves.toMatchObject({ id: invited.id });
      expect(h.auditLogs).toEqual([
        expect.objectContaining({ action: "MEMBER_INVITE_ACCEPTED", targetId: invited.id }),
      ]);
    });

    it("never returns the raw session token", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited);

      const res = await acceptInvitation(redemption(invited, token));

      const sessionToken = sessionCookie()!.split(".")[0];
      const { internalAdapter } = await getStaffAuth().$context;
      const stored = await internalAdapter.findSession(sessionToken);
      expect(stored?.user.id, "that part of the cookie is the session's token").toBe(invited.id);
      expect(JSON.stringify(res)).not.toContain(sessionToken);
    });

    it.each([
      ["with no sign-in row yet", []],
      ["whose sign-in row is already there", ["salt:an-older-password"]],
    ])("saves the password for a member %s, in the one write that activates them", async (_label, older) => {
      const { invited, token } = await issueInvite();
      const row = { id: `cred_${invited.id}`, userId: invited.id, accountId: invited.id, providerId: "credential" };
      h.accounts.push(...older.map((password) => ({ ...row, password })));
      const checkedTokenHash = invited.inviteTokenHash;

      await acceptInvitation(redemption(invited, token));

      // One write, so neither store can hold a password the other does not.
      expect(h.updates).toHaveLength(1);
      expect(h.updates[0].where).toEqual({
        id: invited.id,
        status: "INVITED",
        inviteTokenHash: checkedTokenHash,
      });
      expect(invited.status).toBe("ACTIVE");
      await expect(verifyPassword(PASSWORD, invited.passwordHash)).resolves.toBe(true);
      expect(h.accounts).toEqual([{ ...row, password: invited.passwordHash }]);
    });

    // Each lands after the link was checked and before the account is activated.
    it.each([
      ["was suspended", { status: "SUSPENDED", inviteTokenHash: null, inviteTokenExpiresAt: null }],
      ["was suspended by hand in SQL, which leaves the link,", { status: "SUSPENDED" }],
      [
        "already redeemed the link in another tab",
        { status: "ACTIVE", inviteTokenHash: null, inviteTokenExpiresAt: null, passwordHash: "salt:the-other-tab" },
      ],
      ["was sent a newer link", { inviteTokenHash: "salt:the-newer-link" }],
    ])("changes nothing when the member %s while the invitation was being accepted", async (_label, change) => {
      const { invited, token } = await issueInvite();
      // So that carrying on past the refusal would start a session.
      await letPasswordSignIn(invited);
      const before = { ...invited };
      h.beforeNextUpdate.value = () => Object.assign(invited, change);

      const res = await acceptInvitation(redemption(invited, token));

      expect(res).toEqual(LINK_REFUSED);
      expect(invited).toEqual({ ...before, ...change });
      expect(h.accounts).toEqual([]);
      expect(sessionCookie()).toBeUndefined();
      expect(h.auditLogs).toEqual([
        expect.objectContaining({
          action: "MEMBER_INVITE_REJECTED",
          targetId: invited.email,
          metadata: { reason: expect.stringMatching(/while it was being accepted/) },
        }),
      ]);

      // With that change undone the same link works, so it alone was the reason.
      Object.assign(invited, before);
      await expect(acceptInvitation(redemption(invited, token))).resolves.toMatchObject({ success: true });
    });

    /** The account is theirs and the link is spent, so the answer must send them to sign in. */
    function expectActiveButSignedOut(res: Awaited<ReturnType<typeof acceptInvitation>>, invited: FakeUser) {
      // No member in it: that is how the page knows nobody was signed in.
      expect(res).toEqual({ success: true, status: 200 });
      expect(invited).toMatchObject({ status: "ACTIVE", inviteTokenHash: null });
      expect(h.auditLogs).toEqual([
        expect.objectContaining({ action: "MEMBER_INVITE_ACCEPTED", targetId: invited.id }),
      ]);
      expect(sessionCookie()).toBeUndefined();
    }

    it("says the account is active when the database goes away before the session starts", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const signIn = vi
        .spyOn(getStaffAuth().api, "signInEmail")
        .mockRejectedValueOnce(new Error("Connection terminated unexpectedly"));

      const res = await acceptInvitation(redemption(invited, token));

      expectActiveButSignedOut(res, invited);
      expect(signIn).toHaveBeenCalledOnce();
      signIn.mockRestore();
      log.mockRestore();
      // What the answer tells them to do works.
      await expect(startSession(invited.email, PASSWORD)).resolves.toMatchObject({ ok: true });
    });

    it("says the account is active when the member may not sign in by the time the session starts", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited, "SUSPENDED");

      const res = await acceptInvitation(redemption(invited, token));

      expectActiveButSignedOut(res, invited);
      await letPasswordSignIn(invited, "ACTIVE");
      await expect(startSession(invited.email, PASSWORD)).resolves.toMatchObject({ ok: true });
    });

    it("burns the token so it cannot be redeemed twice", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited);
      const first = await acceptInvitation(redemption(invited, token));
      expect(first.success).toBe(true);
      await signOut();
      const redeemed = { ...invited };

      await expect(acceptInvitation(redemption(invited, token))).resolves.toEqual(LINK_REFUSED);

      expect(invited).toEqual(redeemed);
      expect(sessionCookie()).toBeUndefined();
    });

    it("rejects a wrong token, an expired token and a mismatched password", async () => {
      const { invited, token } = await issueInvite();
      await letPasswordSignIn(invited);

      // All redemption failures share one message so the endpoint cannot be
      // used to tell an expired invite from a non-existent account.
      await expect(acceptInvitation(redemption(invited, "definitely-not-the-token"))).resolves.toEqual(
        LINK_REFUSED
      );

      const mismatch = await acceptInvitation({
        ...redemption(invited, token),
        confirmPassword: "DifferentPassword1",
      });
      expect(mismatch.success).toBe(false);
      expect(mismatch.status).toBe(400);

      const expiresAt = invited.inviteTokenExpiresAt;
      invited.inviteTokenExpiresAt = new Date(Date.now() - 1000);
      await expect(acceptInvitation(redemption(invited, token))).resolves.toEqual(LINK_REFUSED);

      expect(invited.status).toBe("INVITED");
      expect(sessionCookie()).toBeUndefined();

      invited.inviteTokenExpiresAt = expiresAt;
      await expect(acceptInvitation(redemption(invited, token))).resolves.toMatchObject({ success: true });
    });

    it("rejects a password below the minimum length", async () => {
      const { invited, token } = await issueInvite();
      const res = await acceptInvitation({
        email: invited.email,
        token,
        password: "short",
        confirmPassword: "short",
      });
      expect(res.success).toBe(false);
      expect(res.status).toBe(400);
      expect(invited.status).toBe("INVITED");
    });

    it("does not reveal whether an unknown email has an account", async () => {
      const res = await acceptInvitation({
        email: "ghost@hopeforstrays.org",
        token: "some-token",
        password: "MyStrongPassword1",
        confirmPassword: "MyStrongPassword1",
      });
      expect(res).toEqual(LINK_REFUSED);
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Access requests (#322)                                          */
  /* ---------------------------------------------------------------- */

  describe("approveAccessRequest", () => {
    let request: FakeUser;

    beforeEach(() => {
      resetSpies();
      request = addAccessRequest({ id: "usr-request", email: "aisyah@example.org" });
    });

    /** Nothing moved: still a waiting request, and nothing sent or audited. */
    function expectRequestUntouched() {
      expect(request).toMatchObject({ status: "PENDING", role: ROLES.STAFF, inviteTokenHash: null });
      expect(sendStaffInvitationEmail).not.toHaveBeenCalled();
      expect(h.auditLogs).toEqual([]);
    }

    /** Refused before any write: nothing moved, and nothing to re-render. */
    function expectRefusedUntouched() {
      expectRequestUntouched();
      expect(revalidatePath).not.toHaveBeenCalled();
    }

    it("returns 401 to a signed-out caller and changes nothing", async () => {
      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 401 });
      expect(inviteFromAccessRequest).not.toHaveBeenCalled();
      expectRefusedUntouched();
    });

    it.each(NON_SUPER_ADMIN_ROLES)("returns 403 to a %s and changes nothing", async (role) => {
      await signInAs(addUser({ id: `usr-${role}`, email: `${role}@hopeforstrays.org`, role }));

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 403 });
      expect(inviteFromAccessRequest).not.toHaveBeenCalled();
      expectRefusedUntouched();
    });

    it("admits a pre-migration ADMIN session, the legacy name for Super Admin", async () => {
      await signInAs(addUser({ id: "usr-legacy", email: "legacy@hopeforstrays.org", role: "ADMIN" }));

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(request.status).toBe("INVITED");
    });

    it.each([
      ["a deprecated role alias", "ADMIN"],
      ["an unknown role", "WIZARD"],
    ])("returns 400 for %s and changes nothing", async (_label, role) => {
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, role as CanonicalRole, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 400 });
      expect(inviteFromAccessRequest).not.toHaveBeenCalled();
      expectRefusedUntouched();
    });

    it.each(["", "next Tuesday", "2026-12-20", "2026-12-20T12:00:00+08:00"])(
      "returns 400 when the expiry the page sent is %j, and changes nothing",
      async (expected) => {
        await signInAs(superAdmin);

        const res = await approveAccessRequest(request.id, ROLES.STAFF, expected);

        // Only the exact string the page was given can match, and the page is given UTC ISO.
        expect(res).toMatchObject({ success: false, status: 400 });
        expect(inviteFromAccessRequest).not.toHaveBeenCalled();
        expectRefusedUntouched();
      }
    );

    it("turns a live request into an invitation with the chosen role and emails the issued token", async () => {
      await signInAs(superAdmin);
      const shown = request.accessRequestExpiresAt!;

      const res = await approveAccessRequest(request.id, ROLES.ANIMAL_MANAGER, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(res.error).toBeUndefined();
      expect(res.data).toMatchObject({ id: request.id, status: "INVITED", role: ROLES.ANIMAL_MANAGER });

      expect(inviteFromAccessRequest).toHaveBeenCalledTimes(1);
      expect(inviteFromAccessRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: request.id,
          role: ROLES.ANIMAL_MANAGER,
          invitedBy: superAdmin.id,
          mode: "approve",
          expectedExpiresAt: shown,
        })
      );
      // Approval works on the request's own row; it never mints a second one.
      expect(createInvitedMember).not.toHaveBeenCalled();
      expect(h.users.filter((u) => u.email === request.email)).toHaveLength(1);

      const settled = vi.mocked(inviteFromAccessRequest).mock.settledResults[0];
      expect(settled?.type).toBe("fulfilled");
      const issued = settled!.value as IssuedInvite;
      expect(sendStaffInvitationEmail).toHaveBeenCalledTimes(1);
      expect(sendStaffInvitationEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          email: request.email,
          token: issued.token,
          userId: request.id,
          roleLabel: ROLE_LABELS.ANIMAL_MANAGER,
          invitedByName: superAdmin.name,
        })
      );
      // The raw token goes to the inbox and nowhere else.
      expect(JSON.stringify(res)).not.toContain(issued.token);

      expect(h.auditLogs).toEqual([
        expect.objectContaining({
          action: "MEMBER_REQUEST_APPROVED",
          actorId: superAdmin.id,
          targetId: request.id,
          metadata: expect.objectContaining({
            assignedRole: ROLES.ANIMAL_MANAGER,
            emailDispatched: true,
          }),
        }),
      ]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");

      // An ordinary invitation now; the request part of the row is gone.
      expect(request).toMatchObject({
        status: "INVITED",
        role: ROLES.ANIMAL_MANAGER,
        invitedBy: superAdmin.id,
        accessRequestExpiresAt: null,
        accessRequestNote: null,
      });
    });

    it("lets the approved person set a password with the emailed link and sign in", async () => {
      await signInAs(superAdmin);
      await approveAccessRequest(request.id, ROLES.VOLUNTEER_COORDINATOR, seenExpiry(request));
      expect(h.sentInvites).toHaveLength(1);
      await signOut();
      await letPasswordSignIn(request);

      const redeemed = await acceptInvitation(redemption(request, h.sentInvites[0].token));

      expect(redeemed.success).toBe(true);
      expect(request).toMatchObject({ status: "ACTIVE", role: ROLES.VOLUNTEER_COORDINATOR });
      await expect(getCurrentSession()).resolves.toMatchObject({ id: request.id });
    });

    it("refuses a request that lapsed while the page was open: 409, no email, no audit, page refreshed", async () => {
      // The page saw this expiry while it was ahead; it is behind now.
      request.accessRequestExpiresAt = new Date(Date.now() - 1000);
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expectRequestUntouched();
      // Re-rendered, so the lapsed row stops offering an Approve that can only fail.
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("refuses a request renewed since the page loaded: 409, and the renewal stays waiting", async () => {
      // The page loaded while the request was live. It has since lapsed, and the page still
      // shows the expiry it had then.
      request.accessRequestExpiresAt = new Date(Date.now() - DAY_MS);
      const stale = seenExpiry(request);
      // The requester asks again: a new name, note and expiry on the same row. Without the
      // expiry check this would be approved, since the row is a live PENDING request again.
      await expect(
        renewLapsedAccessRequest({
          email: request.email,
          name: "Aisyah binti Rahman",
          note: "I start Monday as the vet",
          expiresAt: new Date(Date.now() + 7 * DAY_MS),
        })
      ).resolves.toBe(true);
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.SUPER_ADMIN, stale);

      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(request).toMatchObject({
        status: "PENDING",
        role: ROLES.STAFF,
        inviteTokenHash: null,
        accessRequestNote: "I start Monday as the vet",
      });
      expect(sendStaffInvitationEmail).not.toHaveBeenCalled();
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("reports, emails and audits an approval that committed, with no read after the write to fail", async () => {
      // A read of the member row failing after the write had landed used to answer 500 for an
      // approval that had happened, with no email and no audit entry.
      h.failMemberReads.value = true;
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.SUPER_ADMIN, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(request).toMatchObject({ status: "INVITED", role: ROLES.SUPER_ADMIN });
      expect(h.sentInvites).toEqual([expect.objectContaining({ email: request.email })]);
      expect(h.auditLogs).toEqual([expect.objectContaining({ action: "MEMBER_REQUEST_APPROVED" })]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it.each([
      ["a rejected request", { status: "REJECTED", accessRequestExpiresAt: null }],
      ["an active member", { status: "ACTIVE", accessRequestExpiresAt: null, accessRequestNote: null }],
      [
        "an invited member",
        {
          status: "INVITED",
          accessRequestExpiresAt: null,
          accessRequestNote: null,
          inviteTokenHash: "salt:live-invite",
        },
      ],
    ])("refuses %s: 409, and the row keeps its status, role and token", async (_label, state) => {
      // The page loaded while it was still a waiting request.
      const seen = seenExpiry(request);
      Object.assign(request, state);
      const before = { ...request };
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.SUPER_ADMIN, seen);

      // Approve must not double as a way to promote a member or re-key their invitation.
      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(request).toEqual(before);
      expect(sendStaffInvitationEmail).not.toHaveBeenCalled();
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("answers 409, sends nothing and refreshes the page when another administrator handled it first", async () => {
      vi.mocked(inviteFromAccessRequest).mockResolvedValueOnce(null);
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(sendStaffInvitationEmail).not.toHaveBeenCalled();
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("keeps the invitation and reports the failure when the email does not send", async () => {
      h.emailShouldFail.value = true;
      await signInAs(superAdmin);

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      // Partial success: the invitation exists and Resend can deliver it.
      expect(res.success).toBe(true);
      expect(res.error).toMatch(/failed to send/i);
      expect(request.status).toBe("INVITED");
      expect(h.auditLogs).toEqual([
        expect.objectContaining({
          action: "MEMBER_REQUEST_APPROVED",
          metadata: expect.objectContaining({ emailDispatched: false }),
        }),
      ]);
    });

    it("spends the same per-administrator budget as inviting", async () => {
      await signInAs(superAdmin);
      for (let i = 0; i < 10; i += 1) {
        const sent = await inviteMember(`budget${i}@hopeforstrays.org`, "Budget Spender", ROLES.STAFF);
        expect(sent.success).toBe(true);
      }

      const res = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 429 });
      expect(inviteFromAccessRequest).not.toHaveBeenCalled();
      expect(request.status).toBe("PENDING");

      // The budget is the administrator's: another Super Admin can still approve.
      const other = addUser({
        id: "usr-super-other",
        email: "other@hopeforstrays.org",
        role: ROLES.SUPER_ADMIN,
      });
      await signInAs(other);
      const second = await approveAccessRequest(request.id, ROLES.STAFF, seenExpiry(request));
      expect(second).toMatchObject({ success: true, status: 200 });
    });
  });

  describe("rejectAccessRequest", () => {
    let request: FakeUser;

    beforeEach(() => {
      resetSpies();
      request = addAccessRequest({ id: "usr-request", email: "aisyah@example.org" });
    });

    it("returns 401 to a signed-out caller and changes nothing", async () => {
      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 401 });
      expect(rejectAccessRequestRecord).not.toHaveBeenCalled();
      expect(request.status).toBe("PENDING");
      expect(h.auditLogs).toEqual([]);
    });

    it.each(NON_SUPER_ADMIN_ROLES)("returns 403 to a %s and changes nothing", async (role) => {
      await signInAs(addUser({ id: `usr-${role}`, email: `${role}@hopeforstrays.org`, role }));

      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 403 });
      expect(rejectAccessRequestRecord).not.toHaveBeenCalled();
      expect(request.status).toBe("PENDING");
      expect(h.auditLogs).toEqual([]);
    });

    it("returns 400 when no request is named", async () => {
      await signInAs(superAdmin);

      const res = await rejectAccessRequest("   ", seenExpiry(request));

      expect(res).toMatchObject({ success: false, status: 400 });
      expect(rejectAccessRequestRecord).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it.each(["", "next Tuesday", "2026-12-20"])(
      "returns 400 when the expiry the page sent is %j, and changes nothing",
      async (expected) => {
        await signInAs(superAdmin);

        const res = await rejectAccessRequest(request.id, expected);

        expect(res).toMatchObject({ success: false, status: 400 });
        expect(rejectAccessRequestRecord).not.toHaveBeenCalled();
        expect(request.status).toBe("PENDING");
        expect(revalidatePath).not.toHaveBeenCalled();
      }
    );

    it("declines the request and keeps its name, address and note on record", async () => {
      await signInAs(superAdmin);
      const shown = request.accessRequestExpiresAt!;

      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(rejectAccessRequestRecord).toHaveBeenCalledWith(request.id, shown);
      expect(res.data).toMatchObject({ id: request.id, status: "REJECTED" });
      expect(request).toMatchObject({
        status: "REJECTED",
        name: "Aisyah Rahman",
        email: "aisyah@example.org",
        accessRequestNote: "I walk the dogs on Saturdays.",
      });
      expect(h.auditLogs).toEqual([
        expect.objectContaining({
          action: "MEMBER_REQUEST_REJECTED",
          actorId: superAdmin.id,
          targetId: request.id,
        }),
      ]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
      expect(sendStaffInvitationEmail).not.toHaveBeenCalled();
    });

    it("declines a request that has lapsed", async () => {
      request.accessRequestExpiresAt = new Date(Date.now() - DAY_MS);
      await signInAs(superAdmin);

      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(request.status).toBe("REJECTED");
    });

    it("does not land on a lapsed request the requester renewed after the page loaded", async () => {
      // The page shows a lapsed request, with only Reject offered.
      request.accessRequestExpiresAt = new Date(Date.now() - DAY_MS);
      const stale = seenExpiry(request);
      // The requester asks again before the click: a fresh request, whose note nobody has read.
      await expect(
        renewLapsedAccessRequest({
          email: request.email,
          name: "Aisyah binti Rahman",
          note: "I start Monday as the vet",
          expiresAt: new Date(Date.now() + 7 * DAY_MS),
        })
      ).resolves.toBe(true);
      await signInAs(superAdmin);

      const res = await rejectAccessRequest(request.id, stale);

      // REJECTED is final for an address, so landing here would close the renewal unread.
      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(request).toMatchObject({ status: "PENDING", accessRequestNote: "I start Monday as the vet" });
      expect(request.accessRequestExpiresAt!.getTime()).toBeGreaterThan(Date.now());
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("reports and audits a rejection that committed, with no read after the write to fail", async () => {
      h.failMemberReads.value = true;
      await signInAs(superAdmin);

      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toMatchObject({ success: true, status: 200 });
      expect(request.status).toBe("REJECTED");
      expect(h.auditLogs).toEqual([expect.objectContaining({ action: "MEMBER_REQUEST_REJECTED" })]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it.each([
      ["an already rejected request", "REJECTED"],
      ["an active member", "ACTIVE"],
      ["an invited member", "INVITED"],
    ])("refuses %s: 409, status unchanged, no audit, page refreshed", async (_label, status) => {
      // The page loaded while it was still a waiting request.
      const seen = seenExpiry(request);
      request.status = status;
      await signInAs(superAdmin);

      const res = await rejectAccessRequest(request.id, seen);

      // Reject must never lock a real member out.
      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(request.status).toBe(status);
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });

    it("answers 409 with no audit, and refreshes the page, when another administrator handled it first", async () => {
      vi.mocked(rejectAccessRequestRecord).mockResolvedValueOnce(null);
      await signInAs(superAdmin);

      const res = await rejectAccessRequest(request.id, seenExpiry(request));

      expect(res).toEqual({ success: false, error: REQUEST_CHANGED, status: 409 });
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/admin/members");
    });
  });

  describe("inviteMember on an address that already has a row", () => {
    beforeEach(async () => {
      resetSpies();
      await signInAs(superAdmin);
    });

    it.each([
      {
        label: "a live PENDING request",
        status: "PENDING",
        accessRequestExpiresAt: new Date(Date.now() + 7 * DAY_MS),
      },
      {
        label: "a lapsed PENDING request",
        status: "PENDING",
        accessRequestExpiresAt: new Date(Date.now() - DAY_MS),
      },
      { label: "a REJECTED request", status: "REJECTED", accessRequestExpiresAt: null },
    ])(
      "invites $label on the same row, renamed, and audits where it came from",
      async ({ status, accessRequestExpiresAt }) => {
        const row = addAccessRequest({
          id: "usr-asked",
          email: "asked@hopeforstrays.org",
          name: "Old Name",
          status,
          accessRequestExpiresAt,
        });

        const res = await inviteMember(row.email, "Nurul Aina", ROLES.VOLUNTEER_COORDINATOR);

        expect(res).toMatchObject({ success: true, status: 201 });
        expect(inviteFromAccessRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: row.id,
            role: ROLES.VOLUNTEER_COORDINATOR,
            invitedBy: superAdmin.id,
            mode: "invite",
            name: "Nurul Aina",
          })
        );
        expect(createInvitedMember).not.toHaveBeenCalled();
        expect(h.users.filter((u) => u.email === row.email)).toEqual([row]);
        expect(row).toMatchObject({
          status: "INVITED",
          role: ROLES.VOLUNTEER_COORDINATOR,
          name: "Nurul Aina",
          invitedBy: superAdmin.id,
          accessRequestExpiresAt: null,
          accessRequestNote: null,
        });
        expect(h.sentInvites).toEqual([expect.objectContaining({ email: row.email })]);
        expect(h.auditLogs).toEqual([
          expect.objectContaining({
            action: "MEMBER_INVITED",
            targetId: row.id,
            metadata: expect.objectContaining({ fromAccessRequestStatus: status }),
          }),
        ]);
      }
    );

    it("creates a new row for an address that never asked, with no request status in the audit", async () => {
      const res = await inviteMember("fresh@hopeforstrays.org", "Fresh Face", ROLES.STAFF);

      expect(res).toMatchObject({ success: true, status: 201 });
      expect(createInvitedMember).toHaveBeenCalledTimes(1);
      expect(inviteFromAccessRequest).not.toHaveBeenCalled();
      const entry = h.auditLogs.find((log) => log.action === "MEMBER_INVITED");
      expect(entry).toBeDefined();
      expect(entry!.metadata).not.toHaveProperty("fromAccessRequestStatus");
    });

    it.each(["ACTIVE", "INVITED", "SUSPENDED"])(
      "still refuses an address that is already a %s member, and writes nothing",
      async (status) => {
        const row = addUser({
          id: "usr-member",
          email: "member@hopeforstrays.org",
          name: "Existing Member",
          status,
          inviteTokenHash: status === "INVITED" ? "salt:live-invite" : null,
        });
        const before = { ...row };

        const res = await inviteMember(row.email, "Someone Else", ROLES.SUPER_ADMIN);

        expect(res).toMatchObject({ success: false, status: 409 });
        expect(inviteFromAccessRequest).not.toHaveBeenCalled();
        expect(createInvitedMember).not.toHaveBeenCalled();
        expect(row).toEqual(before);
        expect(h.sentInvites).toHaveLength(0);
        expect(h.auditLogs).toEqual([]);
      }
    );

    it("answers 409 and creates nothing when another administrator handled the request first", async () => {
      const row = addAccessRequest({ id: "usr-asked", email: "asked@hopeforstrays.org" });
      vi.mocked(inviteFromAccessRequest).mockResolvedValueOnce(null);

      const res = await inviteMember(row.email, "Nurul Aina", ROLES.STAFF);

      expect(res).toMatchObject({ success: false, status: 409 });
      // No falling back to a fresh row for the same address.
      expect(createInvitedMember).not.toHaveBeenCalled();
      expect(h.users.filter((u) => u.email === row.email)).toHaveLength(1);
      expect(h.sentInvites).toHaveLength(0);
      expect(h.auditLogs).toEqual([]);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("role and status controls on an access request", () => {
    beforeEach(async () => {
      resetSpies();
      await signInAs(superAdmin);
    });

    const REQUEST_STATES = [
      { status: "PENDING", accessRequestExpiresAt: new Date(Date.now() + 7 * DAY_MS) },
      { status: "REJECTED", accessRequestExpiresAt: null },
    ];

    it.each(REQUEST_STATES)(
      "updateMemberRole refuses a $status request and writes nothing",
      async (state) => {
        const row = addAccessRequest({ id: "usr-asked", email: "asked@hopeforstrays.org", ...state });
        const before = { ...row };

        const res = await updateMemberRole(row.id, ROLES.SUPER_ADMIN);

        expect(res).toMatchObject({ success: false, status: 409 });
        expect(res.error).toMatch(/access request/i);
        expect(updateMemberRoleRecord).not.toHaveBeenCalled();
        expect(row).toEqual(before);
        expect(h.auditLogs).toEqual([]);
      }
    );

    it.each(
      REQUEST_STATES.flatMap((state) =>
        (["ACTIVE", "SUSPENDED"] as const).map((requested) => ({ ...state, requested }))
      )
    )(
      "toggleMemberStatus refuses to make a $status request $requested, and writes nothing",
      async ({ requested, ...state }) => {
        const row = addAccessRequest({ id: "usr-asked", email: "asked@hopeforstrays.org", ...state });
        const before = { ...row };

        const res = await toggleMemberStatus(row.id, requested);

        // "Reactivate" on a request would admit a stranger who was never sent an invitation.
        expect(res).toMatchObject({ success: false, status: 409 });
        expect(res.error).toMatch(/access request/i);
        expect(updateMemberStatusRecord).not.toHaveBeenCalled();
        expect(row).toEqual(before);
        expect(h.auditLogs).toEqual([]);
      }
    );
  });
});
