import { describe, it, expect, beforeEach, vi } from "vitest";
import { Prisma } from "@prisma/client";
import {
  findUserByEmail,
  findUserById,
  createUser,
  listUsers,
  resetUserStore,
} from "@/lib/server/userStore";
import { ROLES } from "@/lib/security/rbac";
import { hashPassword } from "@/lib/security/crypto";

// The client, doubled so a test can stand a database behind it. Until one does, every query
// rejects with P1001 as the offline client does, and the store serves its in-memory seed.
const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

beforeEach(() => {
  const offline = Object.assign(new Error("No DATABASE_URL is configured."), { code: "P1001" });
  for (const fn of Object.values(db.user)) fn.mockReset().mockRejectedValue(offline);
});

describe("User Store Repository", () => {
  beforeEach(async () => {
    await resetUserStore();
  });

  it("should have pre-seeded demo accounts available on initialization", async () => {
    const admin = await findUserByEmail("admin@hopeforstrays.org");
    expect(admin).not.toBeNull();
    expect(admin?.role).toBe(ROLES.SUPER_ADMIN);
    expect(admin?.name).toBe("Dr. Sarah Tan");

    const coord = await findUserByEmail("coordinator@hopeforstrays.org");
    expect(coord).not.toBeNull();
    expect(coord?.role).toBe(ROLES.VOLUNTEER_COORDINATOR);

    const staff = await findUserByEmail("staff@hopeforstrays.org");
    expect(staff).not.toBeNull();
    expect(staff?.role).toBe(ROLES.STAFF);
  });

  it("should find users by email in a case-insensitive manner with whitespace trimming", async () => {
    const user1 = await findUserByEmail("  ADMIN@HopeForStrays.ORG  ");
    expect(user1).not.toBeNull();
    expect(user1?.email).toBe("admin@hopeforstrays.org");
  });

  it("should find user by unique ID", async () => {
    const user = await findUserById("usr-admin-01");
    expect(user).not.toBeNull();
    expect(user?.email).toBe("admin@hopeforstrays.org");

    const notFound = await findUserById("non-existent-id-999");
    expect(notFound).toBeNull();
  });

  it("should create and register a new user successfully", async () => {
    const passwordHash = await hashPassword("VolunteerPassword123!");
    const newUser = await createUser({
      name: "Marcus Aurelius",
      email: "marcus@shelter.org",
      passwordHash,
      role: ROLES.CONTENT_EDITOR,
    });

    expect(newUser.id).toMatch(/^usr-/);
    expect(newUser.name).toBe("Marcus Aurelius");
    expect(newUser.email).toBe("marcus@shelter.org");
    expect(newUser.role).toBe(ROLES.CONTENT_EDITOR);

    // Verify lookup succeeds
    const found = await findUserByEmail("marcus@shelter.org");
    expect(found?.id).toBe(newUser.id);
  });

  it("should reject creating a user with a duplicate email", async () => {
    const passwordHash = await hashPassword("ValidPass1234");

    await expect(
      createUser({
        name: "Duplicate User",
        email: "admin@hopeforstrays.org", // Already exists
        passwordHash,
        role: ROLES.STAFF,
      })
    ).rejects.toThrow(/already exists/i);
  });

  it("should list all users without leaking sensitive password hashes", async () => {
    const users = await listUsers();
    expect(users.length).toBeGreaterThanOrEqual(3);

    for (const u of users) {
      expect(u.id).toBeDefined();
      expect(u.email).toBeDefined();
      expect(u.role).toBeDefined();
      // passwordHash should NOT be present in list output
      expect((u as Record<string, unknown>).passwordHash).toBeUndefined();
    }
  });
});

/**
 * Sign-in against a `users` table that has not had #322's migration yet.
 *
 * `main` deploys on merge, so the code can reach production before migration.sql has run there.
 * A query that names a column the table lacks fails with P2022, and a query with no `select`
 * names every column the schema declares, the new ones included. This store swallows that as an
 * outage, so without its own `select` every real account was answered "invalid password", the
 * owner's included, and nothing was logged in production.
 *
 * The double below is that table. It answers only queries that name columns it has.
 */
describe("userStore against a users table from before #322", () => {
  /** The columns `users` had before #322 added accessRequestExpiresAt and accessRequestNote. */
  const PRE_322_USER_COLUMNS = new Set([
    "id",
    "email",
    "name",
    "passwordHash",
    "role",
    "status",
    "pinHash",
    "lastLoginAt",
    "invitedBy",
    "inviteTokenHash",
    "inviteTokenExpiresAt",
    "createdAt",
    "updatedAt",
  ]);

  interface QueryArgs {
    where?: { id?: string; email?: string };
    data?: Record<string, unknown>;
    select?: Record<string, boolean>;
  }

  const OWNER = {
    id: "usr-owner",
    email: "owner@shelter.example",
    name: "Shelter Owner",
    passwordHash: "salt:owner-hash",
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    pinHash: null,
    lastLoginAt: null,
    invitedBy: null,
    inviteTokenHash: null,
    inviteTokenExpiresAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
  };

  /** What Prisma asks Postgres for: the `select`, or with none, every column in the schema. */
  function columnsNamed(args: QueryArgs): string[] {
    const { select } = args;
    return select
      ? Object.keys(select).filter((column) => select[column])
      : Object.values(Prisma.UserScalarFieldEnum);
  }

  /** Refuses a query as Postgres would, then projects a row to the columns it named. */
  function answer(args: QueryArgs) {
    const named = [...columnsNamed(args), ...Object.keys(args.data ?? {})];
    const missing = named.find((column) => !PRE_322_USER_COLUMNS.has(column));
    if (missing) {
      throw Object.assign(new Error(`The column \`users.${missing}\` does not exist in the current database.`), {
        code: "P2022",
      });
    }
    return (row: Record<string, unknown>) =>
      Object.fromEntries(columnsNamed(args).map((column) => [column, row[column]]));
  }

  beforeEach(() => {
    const rows: Record<string, unknown>[] = [{ ...OWNER }];
    db.user.findUnique.mockImplementation(async (args: QueryArgs) => {
      const project = answer(args);
      const row = rows.find((r) =>
        args.where?.email !== undefined ? r.email === args.where.email : r.id === args.where?.id
      );
      return row ? project(row) : null;
    });
    db.user.findMany.mockImplementation(async (args: QueryArgs) => rows.map(answer(args)));
    db.user.create.mockImplementation(async (args: QueryArgs) => {
      const project = answer(args);
      const row = { ...OWNER, ...args.data, id: "usr-db-new", status: "ACTIVE" };
      rows.push(row);
      return project(row);
    });
  });

  const OWNER_RECORD = {
    id: OWNER.id,
    email: OWNER.email,
    name: OWNER.name,
    passwordHash: OWNER.passwordHash,
    role: OWNER.role,
    status: OWNER.status,
    createdAt: OWNER.createdAt.toISOString(),
    updatedAt: OWNER.updatedAt.toISOString(),
  };

  it("finds a real account by email, hash and status included, so it can sign in", async () => {
    await expect(findUserByEmail("  Owner@Shelter.example ")).resolves.toEqual(OWNER_RECORD);
  });

  it("finds a real account by id", async () => {
    await expect(findUserById(OWNER.id)).resolves.toEqual(OWNER_RECORD);
  });

  it("creates an account in the database rather than only in memory", async () => {
    const created = await createUser({
      name: "New Volunteer",
      email: "new@shelter.example",
      passwordHash: "salt:new-hash",
      role: ROLES.STAFF,
    });

    expect(created.id).toBe("usr-db-new");
  });

  it("lists the database's accounts, without their password hashes", async () => {
    const listed: Partial<typeof OWNER_RECORD> = { ...OWNER_RECORD };
    delete listed.passwordHash;

    await expect(listUsers()).resolves.toEqual([listed]);
  });

  it("names every column it reads, and only columns the table had before #322", async () => {
    await findUserByEmail(OWNER.email);
    await findUserById(OWNER.id);
    await createUser({ name: "Named Columns", email: "named@shelter.example", passwordHash: "salt:x", role: ROLES.STAFF });
    await listUsers();

    const calls = [db.user.findUnique, db.user.findMany, db.user.create].flatMap((fn) => fn.mock.calls);
    expect(calls).toHaveLength(4);
    for (const [args] of calls as [QueryArgs][]) {
      // No `select` would name every column the schema has, the new ones included.
      expect(args.select).toBeDefined();
      expect(Object.keys(args.select!).filter((column) => !PRE_322_USER_COLUMNS.has(column))).toEqual([]);
      expect(args.select).not.toHaveProperty("accessRequestExpiresAt");
      expect(args.select).not.toHaveProperty("accessRequestNote");
    }
    // A listing never returns a hash, so it does not read one.
    expect(db.user.findMany.mock.calls[0][0].select).not.toHaveProperty("passwordHash");
  });
});
