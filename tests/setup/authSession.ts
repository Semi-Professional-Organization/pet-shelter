import type { SessionUser } from "@/lib/security/session";
import { ROLES, USER_STATUSES, type Role, type UserStatus } from "@/lib/security/permissions";

// The session modules are imported inside the functions that use them, never here. Seventeen suites
// mock `@/lib/server/prisma` with a factory that loads this file, and an import of `server/auth` at
// the top would reach the module still being mocked: the suite then fails to load, or hangs.
//
// The library itself loads here, before any clock starts. It imports nothing of ours, and on a busy
// machine it takes 5 to 8 s, which a file's first `signInAs` would spend inside a 10 s hook (#459).
import "better-auth";

/** Re-exported so a suite needs one import for the whole sign-in ceremony. */
export type { Role };

/**
 * Signing a test in, in one line.
 *
 * Admin mutations refuse every unauthenticated caller in every environment --
 * `getAdminActorOrThrow()` in `src/actions/pets.ts` used to make an exception for
 * any build that was not production, and no longer does
 * (`docs/archives/tasks/URGENT_NONPRODUCTION_ADMIN_BYPASS.md`). So a suite that drives one
 * has to hold a real session.
 *
 * Three files had each grown their own copy of that ceremony before this module
 * existed. Centralising it is not tidiness: the alternative to a one-liner that
 * works is an author who reaches for `vi.mock("@/lib/security/adminSession")` and
 * relocates the authentication hole into the test suite.
 *
 * `signInAs` skips the password and nothing else: it starts a real session in the store the app
 * reads, sets the same signed cookie, and throws if the app cannot read it back. That last part
 * matters because a test expecting a refusal passes just as well when nobody is signed in. A test
 * that forgets to call it is refused by the same code path a browser would be. The password path
 * itself is covered by `tests/unit/auth.test.ts` and `tests/integration/db/staffSignIn.postgres.test.ts`.
 *
 * ## Call it from the suite's own `beforeEach`
 *
 * The harness in `nextMocks.ts` clears the cookie jar before every test, and
 * setup-file hooks run ahead of a test file's own, so signing in at module or
 * `describe` scope is wiped before the test body runs.
 *
 * ## It is inert under a local `next/headers` mock
 *
 * A file that declares its own `vi.mock("next/headers", ...)` replaces the
 * harness for that file, and these cookies land in a jar nothing reads. Delete
 * the local mock and use the harness — that is what the two suites migrated
 * alongside this module did.
 */

/** Who a test signs in as; `expiresAt` comes from the session it gets. */
export type TestIdentity = Omit<SessionUser, "expiresAt">;

/** The administrator an admin-mutation suite acts as unless it needs another. */
export const TEST_ADMIN: TestIdentity = {
  id: "usr-admin-01",
  email: "admin@hopeforstrays.org",
  name: "Dr. Sarah Tan",
  role: ROLES.ADMIN,
};

/**
 * `TEST_ADMIN` as a complete `SessionUser`, for repository calls that take an
 * `actor` argument directly (`insertServerPet(pet, actor)`) rather than reading a
 * cookie. Same identity as the signed-in one on purpose, so a suite that seeds
 * fixtures and then mutates through the actions produces one coherent audit trail.
 */
export const TEST_ADMIN_ACTOR: SessionUser = {
  ...TEST_ADMIN,
  expiresAt: Date.now() + 24 * 60 * 60 * 1000,
};

/** A conventional identity per role, for tests that only care which role acted. */
export function identityForRole(role: Role): TestIdentity {
  return {
    id: `usr-${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@hopeforstrays.org`,
    name: `Test ${role}`,
    role,
  };
}

/**
 * A `users` row as a Prisma double returns it.
 *
 * Carries more than `findMemberAuthStateById` selects on purpose. A double
 * answering `user.findUnique` answers it for *every* caller, and
 * `memberStore.toMemberRecord` dereferences `createdAt` and `updatedAt`. A row with only
 * the four authorization columns turns that into a `TypeError` on `undefined`
 * instead of the safe `null` it used to get.
 */
export interface TestMemberRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: "ACTIVE";
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The `users` row a Prisma double should return for a signed-in test identity.
 *
 * Lives beside `identityForRole` because it is that function read backwards,
 * and a mirror kept in another file is a mirror that drifts.
 *
 * Needed because `getVerifiedSession` re-reads the member on every guarded
 * call, so a doubled Prisma has to answer for the member the suite signed in as. A
 * double that answers `null` means a deleted member, who is refused.
 *
 * Resolves exactly the identities this module mints — the `identityForRole`
 * ids and `TEST_ADMIN` — and returns null for anything else. That is not a gap:
 * an id no test signs in as is a member who does not exist, and must stay
 * unauthenticated. The seeded `INITIAL_STAFF_USERS` `usr-coord-01`,
 * `usr-animal-01` and `usr-editor-01` are deliberately among the nulls; they
 * are database fixtures rather than test identities, and an earlier version's
 * claim that a numeric suffix always resolved to a role was wrong for three of
 * the five.
 *
 * The row is built *from* the identity rather than re-derived, so the name and
 * email cannot drift from what the suite signed in as. `readVerifiedSession`
 * now overwrites the session's name and email with this row's, so a synthesised
 * `Test ADMIN` here would silently rename `TEST_ADMIN` ("Dr. Sarah Tan") in
 * every audit row and rendered header a suite asserts on.
 */
export function memberRowForId(id: string | undefined): TestMemberRow | null {
  if (!id?.startsWith("usr-")) return null;

  if (id === TEST_ADMIN.id) return memberRowFor(TEST_ADMIN);

  // `identityForRole` mints `usr-<role lowercased>`.
  const role = id.slice("usr-".length).toUpperCase();
  if (!Object.values(ROLES).includes(role as Role)) return null;

  return memberRowFor(identityForRole(role as Role));
}

/**
 * A `prisma.user.findUnique` double for the member re-read `getVerifiedSession`
 * makes on every guarded call: it answers with `memberRowForId`. The one place
 * that knows the lookup's shape, so a change to it is made once for every suite
 * that signs in, not in each suite's own double.
 */
export async function findMemberRow(args?: { where?: { id?: string } }): Promise<TestMemberRow | null> {
  return memberRowForId(args?.where?.id);
}

/** The stored row for an identity, mirroring it field for field. */
function memberRowFor(identity: TestIdentity): TestMemberRow {
  return {
    id: identity.id,
    name: identity.name,
    email: identity.email,
    role: identity.role,
    status: "ACTIVE",
    // Never verified against: these suites do not present a password.
    passwordHash: "scrypt:test-fixture-hash",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

/** What sign-in knows about a person, for a suite that drives the real `loginAction` or `acceptInvitation`. */
export interface TestAccount extends TestIdentity {
  status?: UserStatus;
  /** From `hashPassword`. Without one the person has no sign-in row, and no password opens the account. */
  passwordHash?: string;
}

/**
 * Puts a person in the store sign-in reads, without signing them in.
 *
 * With no database that is the in-memory store, reset before every test, and an existing row is
 * overwritten: `TEST_ADMIN` shares its id with a seeded Super Admin and has to be an ADMIN here. With
 * one (the integration-db tier) an existing row is never touched, because it may be a developer's.
 */
export async function addAccount({ status = USER_STATUSES.ACTIVE, passwordHash, ...person }: TestAccount): Promise<void> {
  const { getStaffAuth } = await import("@/lib/server/auth");
  const { adapter } = await getStaffAuth().$context;
  const byId = [{ field: "id", value: person.id }];
  const existing = await adapter.findOne({ model: "user", where: byId });

  if (adapter.id !== "memory") {
    if (existing) return;
    const { prisma } = await import("@/lib/server/prisma");
    const password = passwordHash ?? "unusable";
    await prisma.user.create({
      data: {
        ...person,
        status,
        passwordHash: password,
        ...(passwordHash && {
          accounts: { create: { accountId: person.id, providerId: "credential", password: passwordHash } },
        }),
      },
    });
    return;
  }

  const user = { ...person, status };
  if (existing) await adapter.update({ model: "user", where: byId, update: user });
  else {
    const now = new Date();
    await adapter.create({
      model: "user",
      data: { ...user, emailVerified: false, image: null, createdAt: now, updatedAt: now },
      forceAllowId: true,
    });
  }

  await adapter.deleteMany({ model: "account", where: [{ field: "userId", value: person.id }] });
  if (passwordHash) {
    const now = new Date();
    await adapter.create({
      model: "account",
      data: {
        userId: person.id,
        accountId: person.id,
        providerId: "credential",
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
    });
  }
}

/** Starts a real session for `who`, sets its cookie, and returns who the app then says is signed in. */
export async function signInAs(who: Role | TestIdentity): Promise<SessionUser> {
  const { id, email, name, role } = typeof who === "string" ? identityForRole(who) : who;
  await addAccount({ id, email, name, role });

  const { getStaffAuth, STAFF_SESSION_COOKIE_NAME } = await import("@/lib/server/auth");
  const { makeSignature } = await import("better-auth/crypto");
  const { internalAdapter, secret } = await getStaffAuth().$context;
  const { token } = await internalAdapter.createSession(id);

  const { cookies } = await import("next/headers");
  (await cookies()).set(STAFF_SESSION_COOKIE_NAME, `${token}.${await makeSignature(token, secret)}`);

  const { getCurrentSession } = await import("@/lib/security/session");
  const session = await getCurrentSession();
  if (session?.id !== id) throw new Error(`signInAs: the app cannot read the session of ${id} back.`);
  return session;
}

/** Signs in as `TEST_ADMIN`. The one line an admin-mutation suite needs. */
export async function signInAsAdmin(): Promise<SessionUser> {
  return signInAs(TEST_ADMIN);
}

/** Signs out, for a test that asserts an unauthenticated refusal. */
export async function signOut(): Promise<void> {
  const { endSession } = await import("@/lib/security/session");
  return endSession();
}
