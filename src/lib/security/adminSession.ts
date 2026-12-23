import { SessionUser } from "@/lib/security/session";
import { getVerifiedSession } from "@/lib/security/dal";
import {
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
  type Permission,
} from "@/lib/security/rbac";

/**
 * The capabilities that make a session "an operator" when no specific
 * permission is named. Mirrors what ADMIN or COORDINATOR could reach before the
 * capability model, so a no-argument call keeps its original meaning.
 */
const ADMIN_WRITE_PERMISSIONS: Permission[] = [
  PERMISSIONS.MANAGE_MEMBERS,
  PERMISSIONS.MANAGE_PETS,
  PERMISSIONS.MANAGE_PET_MEDIA,
  PERMISSIONS.MANAGE_CONTENT,
  PERMISSIONS.MANAGE_SETTINGS,
  PERMISSIONS.REVIEW_APPLICATIONS,
];

/**
 * Resolves the signed-in member authorized for Admin operations, or `null`.
 *
 * Returns the actor rather than a bare boolean so callers can name *who* acted
 * in `recordAuditLog`, which `docs/architecture/LAYERS.md` §9 rule 5 requires of
 * every privileged mutation. `null` is the only unauthorized value, so
 * `if (!principal)` reads exactly as the old `if (!isAuthorized)` did.
 *
 * The staff session is the only way in. A second way, an `admin_session` cookie
 * equal to `ADMIN_SECRET_KEY`, was removed on 2026-12-23
 * (`tasks/decisions/2026-12-23-the-legacy-admin-cookie-and-its-secret-are-gone.md`).
 *
 * @throws {SessionCheckUnavailableError} when nobody can say who is signed in. `null`
 * would tell an administrator they are not allowed, during an outage.
 */
export async function verifyAdminSession(
  permission?: Permission
): Promise<SessionUser | null> {
  // Resolved through the DAL, which re-reads the member's live role and
  // status, so a suspension or demotion applies on the next request rather
  // than whenever the 24-hour session happens to expire.
  //
  // The test here used to be `role === ADMIN || role === COORDINATOR`. That
  // predates the capability model and would now reject an ANIMAL_MANAGER
  // outright, so it asks for the capability the caller actually needs.
  // Omitting `permission` preserves the original coarse meaning — "holds some
  // admin write capability" — for callers that only need to know the request
  // came from an operator.
  const session = await getVerifiedSession();
  const authorized = permission
    ? hasPermission(session, permission)
    : hasAnyPermission(session, ADMIN_WRITE_PERMISSIONS);

  return authorized ? session : null;
}
