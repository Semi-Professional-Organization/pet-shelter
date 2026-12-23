import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, isAPIError } from "better-auth/api";
import { parseSetCookieHeader } from "better-auth/cookies";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { hashPassword, verifyPassword } from "@/lib/security/crypto";
import { USER_STATUSES } from "@/lib/security/permissions";
import { SessionCheckUnavailableError } from "@/lib/security/rbac";
import { getBetterAuthSecret } from "@/lib/security/secrets";
import { DatabaseNotConfiguredError, prisma } from "@/lib/server/prisma";
import { INITIAL_STAFF_USERS } from "@/lib/server/userStore";
import { registerStateReset } from "@/lib/stateResets";

/**
 * Staff sign-in and sessions, on self-hosted Better Auth
 * (`docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`).
 *
 * The library proves who somebody is and keeps their session. What they may do stays ours: roles,
 * the member status, the audit log and the sign-in limits.
 *
 * **Its HTTP handler is never mounted.** `/api/auth/*` would accept a sign-in that skips the limits,
 * the audit log and the published-password refusal in `loginAction`, because the library's own limits
 * do not cover direct calls and its route knows nothing of ours.
 *
 * Only `security/session.ts` and `proxy.ts` call the functions below. A session they return says who
 * is signed in and nothing about whether they may still act: that is `security/dal.ts`.
 */

/**
 * The staff session cookie. Its value is the session's token and a signature; the row it names is in
 * `auth_sessions`. `security/session.ts` writes it, with its attributes.
 */
export const STAFF_SESSION_COOKIE_NAME = "hope_staff_session";

/** A session ends 24 hours after sign-in, however much it is used. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

/** A signed-in member as the session's own store holds them now. Never carries the session token. */
export interface StaffSession {
  id: string;
  email: string;
  name: string;
  /** As stored: a deprecated alias stays one (see `normalizeRole`). */
  role: string;
  status: string;
  expiresAt: number;
}

export type StartedStaffSession =
  | { ok: true; cookieValue: string; session: StaffSession }
  | { ok: false; reason: "invalid-credentials" }
  /** The password was right and the account may not sign in. */
  | { ok: false; reason: "not-active"; member: Omit<StaffSession, "expiresAt"> };

/** Read when this module loads, as `prisma.ts` reads it, so the two cannot disagree. */
const hasDatabase = Boolean(process.env.DATABASE_URL);

const MEMBER_NOT_ACTIVE = "MEMBER_NOT_ACTIVE";

// ── No database: the demo accounts, in memory ─────────────────────────────

type OfflineStore = Record<"user" | "authAccount" | "authSession" | "authVerification", Record<string, unknown>[]>;

/** The seeded staff, as rows of the tables Better Auth reads. Nobody else can sign in offline. */
function seededOfflineStore(): OfflineStore {
  return {
    user: INITIAL_STAFF_USERS.map(({ id, email, name, role, createdAt, updatedAt }) => ({
      id,
      email,
      name,
      role,
      status: USER_STATUSES.ACTIVE,
      emailVerified: false,
      image: null,
      createdAt: new Date(createdAt),
      updatedAt: new Date(updatedAt),
    })),
    authAccount: INITIAL_STAFF_USERS.map(({ id, passwordHash, createdAt, updatedAt }) => ({
      id: `cred_${id}`,
      userId: id,
      accountId: id,
      providerId: "credential",
      password: passwordHash,
      createdAt: new Date(createdAt),
      updatedAt: new Date(updatedAt),
    })),
    authSession: [],
    authVerification: [],
  };
}

/** On `globalThis`, because `proxy.ts` is bundled apart from the app and has to see the same sessions. */
const globalForAuth = globalThis as unknown as { offlineStaffStore: OfflineStore | undefined };

function offlineStore(): OfflineStore {
  return (globalForAuth.offlineStaffStore ??= seededOfflineStore());
}

/** Back to the seed, in place: the auth object keeps the store it was built with. For tests. */
function resetOfflineStaffStore(): void {
  if (globalForAuth.offlineStaffStore) Object.assign(globalForAuth.offlineStaffStore, seededOfflineStore());
}

registerStateReset("offlineStaffStore", resetOfflineStaffStore);

/** The live role and status of an account when there is no database. Null when nobody has that id. */
export function findOfflineMemberAuthState(id: string): Omit<StaffSession, "id" | "expiresAt"> | null {
  const user = offlineStore().user.find((row) => row.id === id);
  if (!user) return null;
  const { email, name, role, status } = user as unknown as StaffSession;
  return { email, name, role, status };
}

// ── The auth object ───────────────────────────────────────────────────────

function buildStaffAuth() {
  // The offline accounts have published passwords. Production without a database refuses to sign
  // anybody in rather than accept them.
  if (!hasDatabase && process.env.NODE_ENV === "production") {
    throw new DatabaseNotConfiguredError();
  }

  return betterAuth({
    // Nothing is served from it. Left out, the library reads six environment variables for one, and it
    // refuses to start on a bad address: a typo in NEXT_PUBLIC_APP_URL would close staff sign-in.
    baseURL: "https://staff-auth.invalid",
    // `secrets`, not `secret`: a BETTER_AUTH_SECRETS variable in the environment beats the singular
    // option, and the secret in use would not be the one `secrets.ts` checked.
    secrets: [{ version: 1, value: getBetterAuthSecret() }],
    telemetry: { enabled: false },
    logger: {
      level: "error",
      // The library hands over the error itself, whose text can quote a row.
      log: (level, message, ...details) =>
        console.error(
          `[auth] ${typeof message === "string" ? message : level}`,
          ...details.map(describeFailureWithoutValues)
        ),
    },
    database: hasDatabase
      ? prismaAdapter(prisma, { provider: "postgresql", transaction: true })
      : memoryAdapter(offlineStore()),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      // The invitation form sets no maximum. The library's own, 128, would refuse a correct password.
      maxPasswordLength: Number.MAX_SAFE_INTEGER,
      password: { hash: hashPassword, verify: ({ hash, password }) => verifyPassword(password, hash) },
    },
    user: {
      // `input: false`, or the library's `updateUser` would let a member change their own role.
      // `passwordHash` is left out on purpose: listed, it would be loaded with every session.
      additionalFields: {
        role: { type: "string", input: false },
        status: { type: "string", input: false },
      },
    },
    session: {
      modelName: "authSession",
      expiresIn: SESSION_MAX_AGE_SECONDS,
      disableSessionRefresh: true,
      // Off, so a deleted session is refused on its next request.
      cookieCache: { enabled: false },
    },
    account: { modelName: "authAccount" },
    verification: { modelName: "authVerification" },
    advanced: {
      // Only the name matters here: `security/session.ts` writes the cookie, `Secure` included.
      useSecureCookies: false,
      cookies: { session_token: { name: STAFF_SESSION_COOKIE_NAME } },
    },
    databaseHooks: {
      session: {
        create: {
          // Left alone, the library signs in a suspended member. Refused here, no session is written.
          before: async ({ userId }) => {
            const member = await findSessionMember(userId);
            if (member?.status !== USER_STATUSES.ACTIVE) {
              throw new APIError("FORBIDDEN", { code: MEMBER_NOT_ACTIVE, member });
            }
          },
        },
      },
    },
  });
}

type StaffAuth = ReturnType<typeof buildStaffAuth>;
let staffAuth: StaffAuth | undefined;

/**
 * Built on first use, not at import: a bad `BETTER_AUTH_SECRET` closes staff sign-in and must leave the
 * public pages, which import this through the DAL, serving.
 */
export function getStaffAuth(): StaffAuth {
  return (staffAuth ??= buildStaffAuth());
}

async function findSessionMember(userId: string): Promise<Omit<StaffSession, "expiresAt"> | null> {
  const { internalAdapter } = await getStaffAuth().$context;
  const user = (await internalAdapter.findUserById(userId)) as StaffSession | null;
  return user && { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
}

// ── What the session layer uses ───────────────────────────────────────────

/** Only the cookie: given the request's other headers, the library stores the member's address and browser. */
function sessionHeaders(cookieValue: string): Headers {
  return new Headers({ cookie: `${STAFF_SESSION_COOKIE_NAME}=${encodeURIComponent(cookieValue)}` });
}

/**
 * Whether the signature is spelled the one way it is issued (#286). The library decodes it before
 * comparing, and the last character of 32 bytes in base64 has two spare bits, so three other characters
 * there would open the same session.
 */
function isExactAsIssued(cookieValue: string): boolean {
  const signature = cookieValue.slice(cookieValue.lastIndexOf(".") + 1);
  return Buffer.from(signature, "base64").toString("base64") === signature;
}

/** The database is unreachable, the secret is unusable, or the schema is behind the code. */
function unavailable(error: unknown): SessionCheckUnavailableError {
  console.error("[auth] Staff sign-in is unavailable:", describeFailureWithoutValues(error));
  return new SessionCheckUnavailableError();
}

/**
 * Checks a password and starts a session, without setting the cookie.
 *
 * An unknown address costs one password hash, as a known one does, so the time taken does not say
 * which addresses have accounts.
 *
 * @throws {SessionCheckUnavailableError} when nobody can be signed in, whatever the password.
 */
export async function startStaffSession(email: string, password: string): Promise<StartedStaffSession> {
  try {
    const { headers, response } = await getStaffAuth().api.signInEmail({
      body: { email, password },
      headers: new Headers(),
      returnHeaders: true,
    });
    const cookie = headers
      .getSetCookie()
      .map((line) => parseSetCookieHeader(line).get(STAFF_SESSION_COOKIE_NAME))
      .find(Boolean);
    if (!cookie?.value) throw new Error("Sign-in returned no session cookie.");

    const { id, name, role, status } = response.user;
    await deleteExpiredSessions(id);
    return {
      ok: true,
      cookieValue: cookie.value,
      session: {
        id,
        email: response.user.email,
        name,
        role,
        status,
        expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
      },
    };
  } catch (error) {
    if (isAPIError(error)) {
      const body = error.body as { code?: string; member?: Omit<StaffSession, "expiresAt"> | null } | undefined;
      if (body?.code === MEMBER_NOT_ACTIVE && body.member) {
        return { ok: false, reason: "not-active", member: body.member };
      }
      if (body?.code === "INVALID_EMAIL_OR_PASSWORD" || body?.code === "INVALID_EMAIL") {
        return { ok: false, reason: "invalid-credentials" };
      }
    }
    throw unavailable(error);
  }
}

/** Nothing else removes them: the library deletes an expired session only when its own cookie returns. */
async function deleteExpiredSessions(userId: string): Promise<void> {
  try {
    const { adapter } = await getStaffAuth().$context;
    await adapter.deleteMany({
      model: "session",
      where: [
        { field: "userId", value: userId },
        { field: "expiresAt", operator: "lt", value: new Date() },
      ],
    });
  } catch (error) {
    // Tidying up. The member is signed in, and the next sign-in tries again.
    console.error("[auth] Expired sessions were not deleted:", describeFailureWithoutValues(error));
  }
}

/**
 * The session a cookie names, with its member's stored role and status, or null when it names none:
 * expired, deleted, or not signed by us.
 *
 * @throws {SessionCheckUnavailableError} when that cannot be known. Null would mean "nobody", and the
 * console signs out on it.
 */
export async function readStaffSession(cookieValue: string): Promise<StaffSession | null> {
  if (!isExactAsIssued(cookieValue)) return null;
  try {
    const found = await getStaffAuth().api.getSession({ headers: sessionHeaders(cookieValue) });
    if (!found) return null;
    // Field by field: `found.session` holds the raw token, and what a session read returns can
    // reach the browser.
    const { id, email, name, role, status } = found.user;
    return { id, email, name, role, status, expiresAt: found.session.expiresAt.getTime() };
  } catch (error) {
    throw unavailable(error);
  }
}

/**
 * Deletes the session a cookie names.
 *
 * ceiling: with the database down the library reports success and the row stays, so a copy of that
 * cookie works again until the session expires. Telling would need the sign-out to refuse.
 */
export async function endStaffSession(cookieValue: string): Promise<void> {
  try {
    await getStaffAuth().api.signOut({ headers: sessionHeaders(cookieValue) });
  } catch (error) {
    // The caller's browser stops naming it either way.
    console.error("[auth] A session was not deleted:", describeFailureWithoutValues(error));
  }
}
