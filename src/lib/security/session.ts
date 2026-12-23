import { cookies } from "next/headers";
import type { Role } from "./permissions";
import {
  SESSION_MAX_AGE_SECONDS,
  STAFF_SESSION_COOKIE_NAME,
  endStaffSession,
  readStaffSession,
  startStaffSession,
  type StartedStaffSession,
} from "@/lib/server/auth";

/**
 * The staff session as the app holds it: the cookie, and who it names.
 *
 * `src/lib/server/auth.ts` keeps the sessions; this module is the only one that writes their cookie.
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** Raw, as stored: a deprecated alias stays one. See `getCurrentSession`. */
  role: Role;
  expiresAt: number;
}

/**
 * The sealed cookie staff carried before Better Auth. Nothing reads it. It is still cleared at sign-in
 * and sign-out, because promoting the build before that one would accept it again, for somebody who has
 * since signed out here. Goes away with step 5 of `docs/tasks/TARGET_BETTER_AUTH_MIGRATION.md`.
 */
const RETIRED_SESSION_COOKIE_NAME = "hope_shelter_session";

const COOKIE_ATTRIBUTES = () =>
  ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  }) as const;

/**
 * Checks a password and, when it opens an ACTIVE account, signs this browser in.
 *
 * We set the cookie rather than the library's `nextCookies` plugin, which reports a sign-in even when
 * the cookie could not be written.
 *
 * @throws {SessionCheckUnavailableError} when nobody can be signed in, whatever the password.
 */
export async function startSession(
  email: string,
  password: string
): Promise<{ ok: true; user: SessionUser } | Extract<StartedStaffSession, { ok: false }>> {
  const started = await startStaffSession(email, password);
  if (!started.ok) return started;

  const cookieStore = await cookies();
  // The cookie is about to be overwritten, and signing out ends only the session the cookie names.
  const replaced = cookieStore.get(STAFF_SESSION_COOKIE_NAME)?.value;
  if (replaced) await endStaffSession(replaced);

  cookieStore.set(STAFF_SESSION_COOKIE_NAME, started.cookieValue, {
    ...COOKIE_ATTRIBUTES(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  cookieStore.set(RETIRED_SESSION_COOKIE_NAME, "", { ...COOKIE_ATTRIBUTES(), maxAge: 0 });

  return { ok: true, user: toSessionUser(started.session) };
}

/** Signs this browser out: deletes the session and clears the cookie, whether or not the delete worked. */
export async function endSession(): Promise<void> {
  const cookieValue = (await cookies()).get(STAFF_SESSION_COOKIE_NAME)?.value;
  if (cookieValue) await endStaffSession(cookieValue);
  await clearSessionCookies();
}

/** Only the browser's side of a sign-out: the session's row stays until it expires. */
export async function clearSessionCookies(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(STAFF_SESSION_COOKIE_NAME, "", { ...COOKIE_ATTRIBUTES(), maxAge: 0 });
  cookieStore.set(RETIRED_SESSION_COOKIE_NAME, "", { ...COOKIE_ATTRIBUTES(), maxAge: 0 });
}

/**
 * Who this browser is signed in as, or null for nobody. Says nothing about whether they may still act:
 * authorization goes through `getVerifiedSession` in `dal.ts`.
 *
 * The role is returned exactly as it is stored. Normalising here was tried and was a privilege
 * escalation: `normalizeRole` folds VOLUNTEER onto STAFF because that is the nearest canonical
 * *identity*, but STAFF holds VIEW_APPLICATIONS and a VOLUNTEER never could read applications, which
 * carry applicant PII under PDPA 2010. Deprecated aliases still authorize correctly, because
 * `permissionsForRole` resolves them itself and fails closed on anything it does not recognise.
 *
 * @throws {SessionCheckUnavailableError} when it cannot be known.
 */
export async function getCurrentSession(): Promise<SessionUser | null> {
  const cookieValue = (await cookies()).get(STAFF_SESSION_COOKIE_NAME)?.value;
  if (!cookieValue) return null;
  const session = await readStaffSession(cookieValue);
  return session && toSessionUser(session);
}

/**
 * Whether the browser sent a session cookie at all, honoured or not.
 *
 * Tells "nobody is signed in" from "signed in as someone the DAL will not honour" (suspended, deleted),
 * which want different pages. It looks only at the cookie: suspending a member deletes their session,
 * so asking whether one exists would answer "nobody", and they would get the sign-in form with no
 * reason. Never authorizes anything.
 */
export async function hasSessionCookie(): Promise<boolean> {
  return Boolean((await cookies()).get(STAFF_SESSION_COOKIE_NAME)?.value);
}

function toSessionUser(session: Omit<SessionUser, "role"> & { role: string }): SessionUser {
  const { id, email, name, role, expiresAt } = session;
  return { id, email, name, role: role as Role, expiresAt };
}
