import { cache } from "react";
import { findMemberAuthStateById } from "@/lib/server/memberStore";
import type { MemberAuthState } from "@/lib/domain/member";
import { findOfflineMemberAuthState } from "@/lib/server/auth";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { isDatabaseNotConfigured } from "@/lib/persistenceMode";
import { getCurrentSession, type SessionUser } from "./session";
import {
  ForbiddenError,
  SessionCheckUnavailableError,
  UnauthorizedError,
  assertHasPermission,
  type Permission,
} from "./rbac";
import { USER_STATUSES } from "./permissions";

/**
 * Server-side Data Access Layer for authorization.
 *
 * A session says who signed in up to 24 hours ago. What they may do is read here, from the member's
 * live row, on every guarded request, so a role change or a suspension applies on the next one.
 * Suspending a member also deletes their sessions; this is what holds when that did not happen, as
 * after a suspension by hand in SQL.
 */

/**
 * Returns the current session with name, email and role as stored now, or null for nobody: signed
 * out, suspended, deleted, or never activated.
 *
 * When the database cannot answer, this throws instead of choosing. Nothing is let through on a
 * session nobody can check, and "nobody" would be wrong: the console signs a member out on it
 * (`useAdminAuth`), and they would come back to a sign-in form that cannot work either. Decided by
 * the owner on 2026-12-23
 * (`tasks/decisions/2026-12-23-a-database-outage-closes-the-admin-area.md`).
 *
 * @throws {SessionCheckUnavailableError}
 */
async function readVerifiedSession(): Promise<SessionUser | null> {
  const session = await getCurrentSession();
  if (!session) return null;

  const authState = await readAuthState(session.id);

  // An allow-list: INVITED, PENDING, REJECTED and SUSPENDED are refused without being named, and so
  // is an id no store holds.
  if (authState?.status !== USER_STATUSES.ACTIVE) return null;

  return {
    id: session.id,
    name: authState.name,
    email: authState.email,
    // Raw, for the reason `getCurrentSession` gives: folding VOLUNTEER onto STAFF would grant it
    // STAFF's application read.
    role: authState.role as SessionUser["role"],
    expiresAt: session.expiresAt,
  };
}

async function readAuthState(id: string): Promise<MemberAuthState | null> {
  try {
    // Queried through the repository rather than Prisma directly: only src/lib/server/ may reach the
    // client (LAYERS.md §L-B2), and this module is authorization policy, not data access.
    return await findMemberAuthStateById(id);
  } catch (error) {
    // Development with no database: the member is in the in-memory store that signed them in. In
    // production that store vouches for five accounts with published passwords, so it never answers.
    if (isDatabaseNotConfigured(error) && process.env.NODE_ENV !== "production") {
      return findOfflineMemberAuthState(id);
    }
    console.error("[auth] A member could not be checked:", describeFailureWithoutValues(error));
    throw new SessionCheckUnavailableError();
  }
}

/**
 * Request-scoped memoization of the session lookup.
 *
 * Re-reading the member row is what makes a suspension take effect immediately,
 * at the cost of a query per guard. Most entry points check once per request,
 * so the saving is narrow rather than dramatic — the concrete case is
 * `getAdminActorOrThrow` in actions/pets.ts, which asks for the capability and
 * then for the actor and so read the same row twice on every pet mutation.
 * `cache` collapses that to one query per request, and more importantly makes
 * the DAL cheap enough to call freely, so a page can gate its UI with
 * `canCurrentUser` without buying another round-trip.
 *
 * Scope note: `cache` is keyed per request in a React server context. Outside
 * one — unit tests, scripts — it degrades to calling straight through, so
 * consecutive calls with different cookies still resolve independently and no
 * session leaks between them. Verified by the auth tests, which sign in as a
 * different role in each case and assert distinct outcomes.
 */
export const getVerifiedSession = cache(readVerifiedSession);

/**
 * Resolves a verified session holding `permission`, or throws.
 *
 * Throws `UnauthorizedError` (401) when signed out, `ForbiddenError` (403) when signed in without the
 * capability, and `SessionCheckUnavailableError` (503) when neither can be known.
 */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const session = await getVerifiedSession();
  assertHasPermission(session, permission);
  return session;
}

/**
 * Non-throwing variant for render-path gating (e.g. hiding a nav tab).
 */
export async function canCurrentUser(permission: Permission): Promise<boolean> {
  try {
    await requirePermission(permission);
    return true;
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) {
      return false;
    }
    throw error;
  }
}
