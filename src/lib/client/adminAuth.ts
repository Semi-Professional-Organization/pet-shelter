"use client";

import { useState, useEffect, useCallback } from "react";
import { loginAction, requestAccessAction, logoutAction, getCurrentUserAction } from "@/actions/auth";
import { ACCESS_REQUEST_RECEIVED_MESSAGE } from "@/lib/domain/member";
import type { Role } from "@/lib/security/permissions";

const AUTH_STORAGE_KEY = "hope_for_strays_admin_session";

export interface AdminUser {
  id?: string;
  email: string;
  name: string;
  /** May be a deprecated alias when read from a cached localStorage session. */
  role: Role | string;
}

type AuthResult = { success: boolean; error?: string; retryAfterSeconds?: number };

/**
 * Keeps the browser's copy of a session the server confirmed or has just started: the
 * console's fallback should its first session check fail. Guarded, because storage access
 * throws where site data is blocked, and losing the copy costs only that fallback.
 *
 * Exported for the invitation page, which calls its own action: importing that action here
 * would bundle it into the admin layout and the sign-in page, which never use it.
 */
export function cacheUser(user: AdminUser): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Storage blocked: the console simply has no fallback.
  }
}

function forgetCachedUser(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Storage blocked: there is no cached copy to mislead anyone.
  }
}

/**
 * Opens the console after a session was created outside the admin layout's own
 * hook: sign-in and invitation acceptance. A request for access creates no session and
 * never comes here.
 *
 * A full document load, never `router.push`. `src/app/admin/layout.tsx` also wraps
 * /admin/login and /admin/invite, mounts there while signed out, and an App Router
 * layout persists across client-side navigation, so its `useAdminAuth` instance kept
 * the signed-out verdict: it blanked the next page and pushed straight back to
 * /admin/login. A new document mounts the layout with the new cookie. /admin then
 * redirects to the first section the member's live role opens.
 *
 * The browser's cached user is what the console falls back on if its first session
 * check fails, so it must describe the new session: `signInStaff` caches the session the
 * server started, and the invitation page calls `cacheUser`, before either gets here.
 */
export function enterAdminConsole(): void {
  // The rule's advice, useRouter().push(), is exactly the navigation the layout bounced.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/admin");
}

/**
 * Signs a staff member in and caches who they are, as the console's fallback if its
 * first session check fails. Not part of `useAdminAuth`: it needs none of the hook's
 * state, and every caller leaves through `enterAdminConsole`, so a hook instance on the
 * sign-in page would only spend a session read nobody uses.
 */
export async function signInStaff(email: string, password: string): Promise<AuthResult> {
  try {
    const result = await loginAction({ email, password });
    if (result.success && result.user) {
      cacheUser(result.user);
      return { success: true };
    }
    return {
      success: false,
      error: result.error || "Invalid credentials",
      retryAfterSeconds: result.retryAfterSeconds,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Authentication failed";
    return { success: false, error: msg };
  }
}

type AccessRequestResult = {
  success: boolean;
  /** On success, the one reply every address gets (`ACCESS_REQUEST_RECEIVED_MESSAGE`). */
  message?: string;
  error?: string;
  retryAfterSeconds?: number;
};

/**
 * Asks for staff access from the public form (#322). A Super Admin approves or rejects the
 * request; approval emails an invitation, and the person sets their password from its link.
 *
 * Deliberately caches no user and leaves nobody to `enterAdminConsole`: asking signs no one
 * in, and a cached user here would hand the console a fallback session the server never
 * started.
 */
export async function requestStaffAccess(data: {
  name: string;
  email: string;
  note?: string;
}): Promise<AccessRequestResult> {
  try {
    const result = await requestAccessAction(data);
    if (result.success) {
      return { success: true, message: result.message || ACCESS_REQUEST_RECEIVED_MESSAGE };
    }
    return {
      success: false,
      error: result.error || "Your request could not be sent.",
      retryAfterSeconds: result.retryAfterSeconds,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Your request could not be sent.";
    return { success: false, error: msg };
  }
}

/**
 * The signed-in member, as the server last confirmed it.
 *
 * `syncWithServer: false` skips the session check, for a caller that has no use for the
 * answer: the admin layout on /admin/login and /admin/invite, which renders those pages
 * as they are. The check is a member-row read through the DAL, and a "nobody" from it
 * would also wipe the cached copy a sign-in is about to rely on.
 */
export function useAdminAuth({ syncWithServer = true }: { syncWithServer?: boolean } = {}) {
  const [user, setUser] = useState<AdminUser | null>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(AUTH_STORAGE_KEY);
        if (saved) {
          return JSON.parse(saved);
        }
      } catch (e) {
        console.error("Auth session parse error", e);
      }
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState(true);
  const [checkFailed, setCheckFailed] = useState(false);

  // Synchronize with server session on mount
  useEffect(() => {
    if (!syncWithServer) return;
    let mounted = true;
    async function syncSession() {
      try {
        const res = await getCurrentUserAction();
        if (mounted) {
          setCheckFailed(false);
          if (res.user) {
            setUser(res.user);
            cacheUser(res.user);
          } else {
            // The server's "nobody" is final: an expired cookie, a suspension, a deleted
            // account. This used to fall back to the cached user, which kept the console
            // and its tabs on screen over sections that all refused the visitor.
            setUser(null);
            forgetCachedUser();
          }
        }
      } catch (e) {
        // A thrown call (network, a Server Action id gone stale after a deploy) is not
        // an answer, so the cached user stays rather than signing a member out on a
        // blip. Each section still gates on the server, so a stale tab costs a 403
        // page whose "Back to Admin" lands correctly, not access.
        //
        // ceiling: on that path the name and tabs come from the last answer this
        // browser cached, which a role change since then makes stale. The upgrade is
        // to hand the layout the verified session from a server component instead of
        // asking for it from the client.
        console.error("Error syncing session:", e);
        if (mounted) setCheckFailed(true);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    syncSession();
    return () => {
      mounted = false;
    };
  }, [syncWithServer]);

  /** False when no answer came: the browser may still hold its cookie, so nothing here changes. */
  const logout = useCallback(async (): Promise<boolean> => {
    try {
      await logoutAction();
    } catch (e) {
      console.error("Logout error", e);
      return false;
    }
    setUser(null);
    // Nobody is what they asked for now, not a check that failed.
    setCheckFailed(false);
    forgetCachedUser();
    if (typeof window !== "undefined") {
      document.cookie = `hope_admin_token=; path=/; max-age=0; SameSite=Lax`;
    }
    return true;
  }, []);

  // No normalised `role` is offered here. It existed to fold a deprecated alias
  // before UI gating read it, and that fold is what gated a VOLUNTEER as STAFF:
  // gate on `user.role` through `roleHasPermission`, which resolves the aliases
  // (and an old lowercase value) itself and fails closed on VOLUNTEER.
  return {
    user,
    isAuthenticated: !!user,
    isLoading,
    /** The server gave no answer, so a missing `user` does not mean "signed out". */
    checkFailed,
    logout,
  };
}
