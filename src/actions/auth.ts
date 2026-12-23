"use server";

import { checkRateLimit } from "@/lib/security/rateLimit";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { checkSharedRateLimit } from "@/lib/security/sharedRateLimit";
import { clearSessionCookies, endSession, getCurrentSession, startSession, type SessionUser } from "@/lib/security/session";
import { getVerifiedSession } from "@/lib/security/dal";
import { recordAuditLog } from "@/lib/domain/auditLog";
import { SessionCheckUnavailableError, normalizeRole } from "@/lib/security/rbac";
import {
  countLiveAccessRequests,
  createAccessRequest,
  findMemberByEmail,
  listActiveSuperAdminEmails,
  recordLogin,
  renewLapsedAccessRequest,
  unusablePasswordHash,
} from "@/lib/server/memberStore";
import { uniqueViolationOn } from "@/lib/server/uniqueViolation";
import { sendAccessRequestAlertEmail } from "@/lib/email";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import {
  ACCESS_REQUEST_ALERT_WINDOW_MS,
  ACCESS_REQUEST_NAME_MAX_LENGTH,
  ACCESS_REQUEST_NOTE_MAX_LENGTH,
  ACCESS_REQUEST_RECEIVED_MESSAGE,
  ACCESS_REQUEST_TTL_DAYS,
  ACCESS_REQUEST_UNAVAILABLE_MESSAGE,
  ACCESS_REQUESTS_FULL_MESSAGE,
  MAX_OUTSTANDING_ACCESS_REQUESTS,
  normalizeAccessRequestNote,
} from "@/lib/domain/member";
import { staffEmailSchema } from "@/lib/validations/member";
import { USER_STATUSES } from "@/lib/security/permissions";
import { isPublishedStaffPassword } from "@/lib/security/publishedPasswords";

export interface AuthResponse {
  success: boolean;
  user?: SessionUser;
  error?: string;
  retryAfterSeconds?: number;
}

/** A request for access never carries a session: nobody is signed in by asking. */
export interface AccessRequestResponse {
  success: boolean;
  /** On success: ACCESS_REQUEST_RECEIVED_MESSAGE, identical for every address. */
  message?: string;
  error?: string;
  retryAfterSeconds?: number;
}

const INVALID_CREDENTIALS_MESSAGE = "Invalid staff email or password. Please check your credentials.";

const SIGN_IN_UNAVAILABLE_MESSAGE =
  "Sign-in is unavailable right now. This does not mean your password is wrong. Please try again in a few minutes.";

/**
 * Validates and authenticates existing staff or volunteers.
 *
 * The order is part of the protection: both limits are spent before anything about the account is
 * looked at, and the account's status is told only to somebody who gave its password.
 */
export async function loginAction(credentials: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  // The shape is checked, because anybody can post to this. The library's refusal of a password that is
  // no string would be reported as an outage.
  const emailKey = typeof credentials?.email === "string" ? credentials.email.trim().toLowerCase() : "";
  if (!emailKey || typeof credentials.password !== "string" || !credentials.password) {
    return { success: false, error: "Email and password are required." };
  }

  // 1. Sliding Window Rate Limiting (5 attempts / min)
  //
  // Per address as well as per account. Keying on the email alone bounds how
  // fast one account can be attacked and does nothing about the attack that
  // actually works against a staff directory: one common password tried once
  // against every address in turn, which never spends a second attempt on any
  // single key. Same defect as the registration limiter below, same fix, and
  // fixed here too because leaving one of two identical holes open is how the
  // next reader concludes the shape is acceptable.
  const loginAddressLimit = await checkAddressRateLimit("login", 20, 60000);
  if (loginAddressLimit.limited) {
    return {
      success: false,
      error: `Too many login attempts. Please wait ${loginAddressLimit.retryAfterSeconds} seconds before trying again.`,
      retryAfterSeconds: loginAddressLimit.retryAfterSeconds,
    };
  }

  const rateLimit = checkRateLimit(`login:${emailKey}`, 5, 60000);
  if (!rateLimit.success) {
    return {
      success: false,
      error: `Too many login attempts. Please wait ${rateLimit.retryAfterSeconds} seconds before trying again.`,
      retryAfterSeconds: rateLimit.retryAfterSeconds,
    };
  }

  // 2. Check the password and start the session
  //
  // A password this public repository publishes is not a credential in production, whichever store
  // vouches for the account. Refused before the lookup, so the caller learns nothing about the
  // account. Outside production the seeded logins are the offline demo, as in sponsorRepository.ts.
  const refusesPublishedPassword =
    process.env.NODE_ENV === "production" && isPublishedStaffPassword(credentials.password);

  let started: Awaited<ReturnType<typeof startSession>>;
  try {
    started = refusesPublishedPassword
      ? { ok: false, reason: "invalid-credentials" }
      : await startSession(emailKey, credentials.password);
  } catch (error) {
    // An outage is not a failed attempt: no audit entry, and never "wrong password".
    if (error instanceof SessionCheckUnavailableError) {
      return { success: false, error: SIGN_IN_UNAVAILABLE_MESSAGE };
    }
    throw error;
  }

  if (!started.ok && started.reason === "invalid-credentials") {
    recordAuditLog({
      actorId: "anonymous",
      actorEmail: emailKey,
      actorRole: "UNKNOWN",
      action: "AUTH_LOGIN_FAILED",
      entity: "Auth",
      entityId: emailKey,
      details: {
        reason: refusesPublishedPassword
          ? "Published staff password refused in production"
          : "Invalid email or password",
      },
    });

    return { success: false, error: INVALID_CREDENTIALS_MESSAGE };
  }

  // 3. The password was right, and the account may not sign in. No session was started.
  if (!started.ok) {
    const { member } = started;
    recordAuditLog({
      actorId: member.id,
      actorEmail: member.email,
      actorRole: normalizeRole(member.role),
      action: "AUTH_LOGIN_BLOCKED",
      entity: "Auth",
      entityId: member.id,
      details: { reason: `Account status is ${member.status}` },
    });

    // An access request (PENDING or REJECTED) has no password anybody chose, so reaching here would
    // need one set by hand. Should it happen anyway, it is answered as a wrong password: there is no
    // invitation to point at, and a declined requester gets none.
    const isAccessRequest =
      member.status === USER_STATUSES.PENDING || member.status === USER_STATUSES.REJECTED;
    return {
      success: false,
      error:
        member.status === USER_STATUSES.SUSPENDED
          ? "This staff account has been suspended. Contact a shelter administrator."
          : isAccessRequest
            ? INVALID_CREDENTIALS_MESSAGE
            : "This account has not been activated yet. Please use the invitation link sent to your email.",
    };
  }

  // 4. Record the sign-in
  // Normalised, so a row still carrying a deprecated alias shows a canonical role in the browser and
  // the audit log. Authorization reads the stored one.
  const user: SessionUser = { ...started.user, role: normalizeRole(started.user.role) };

  // Awaited deliberately. Serverless hosts suspend execution once the response
  // is sent, so a fire-and-forget write here can simply be dropped — and this
  // is one indexed UPDATE by primary key.
  await recordLogin(user.id);

  recordAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: "AUTH_LOGIN_SUCCESS",
    entity: "Auth",
    entityId: user.id,
  });

  return { success: true, user };
}

/**
 * What a refused request budget tells the caller. An unreadable budget is an outage, not the
 * caller's fault, so it says so instead of "too many".
 */
function requestRefusal(limit: { retryAfterSeconds: number } | { unavailable: true }): AccessRequestResponse {
  // No `retryAfterSeconds` for an outage: the login page turns it into a countdown that also
  // disables sign-in, which does not depend on this table.
  if ("unavailable" in limit) {
    return { success: false, error: ACCESS_REQUEST_UNAVAILABLE_MESSAGE };
  }
  return {
    success: false,
    error: `Too many access requests. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
    retryAfterSeconds: limit.retryAfterSeconds,
  };
}

/**
 * Tells every ACTIVE Super Admin that requests are waiting, at most once per
 * ACCESS_REQUEST_ALERT_WINDOW_MS across every instance, so a flood of requests is one email.
 *
 * ceiling: a request that arrives while the window is closed is not announced on its own; it
 * shows in the next alert's count only if another request opens a new window. The window is
 * also spent before any email is attempted, so if the mail provider fails, no alert goes out
 * until the next window either. The Members page
 * is the source of truth, and its count is what an administrator acts on. The upgrade is a
 * trailing alert at the window's end, which needs a scheduler this deployment does not have.
 */
async function alertSuperAdmins(now: Date): Promise<void> {
  const gate = await checkSharedRateLimit("access-request-alert", 1, ACCESS_REQUEST_ALERT_WINDOW_MS);
  if (!gate.success) return;
  const [recipients, liveRequestCount] = await Promise.all([
    listActiveSuperAdminEmails(),
    countLiveAccessRequests(now),
  ]);
  // One email each, so no Super Admin's address is shown to the others.
  for (const to of recipients) {
    await sendAccessRequestAlertEmail({ to, liveRequestCount });
  }
}

/**
 * Records a request for staff access from the public form (#322). Never creates a working
 * account and never signs anyone in.
 *
 * A request is a `users` row with status PENDING and an unusable password. A Super Admin
 * approves it on /admin/members, which turns it into an ordinary invitation: the emailed link
 * is what proves the requester owns the address, and it is where they choose a password.
 * Until then nothing on the row can authenticate, and the DAL refuses any session for a
 * non-ACTIVE member regardless.
 *
 * Every well-formed request that is not throttled gets a reply worded the same, whatever the
 * address already is. The form is public, and "this address already has an account" would let
 * anyone test whether an address is shelter staff. What actually happened is in the audit log
 * only. The wording is all this guarantees: the cap and the response time can still, slowly, tell
 * a known address from a new one. Both are recorded limits, see
 * tasks/open/the-public-access-request-form-has-known-limits.md.
 */
export async function requestAccessAction(data: {
  name: string;
  email: string;
  /** Optional note to the approver, at most ACCESS_REQUEST_NOTE_MAX_LENGTH characters. */
  note?: string;
}): Promise<AccessRequestResponse> {
  const name = (data.name || "").trim();
  // The schema the invitation is redeemed with, so the form never takes an address that, once
  // approved, could not be activated. The bound is the longest address SMTP can carry.
  const parsedEmail = staffEmailSchema.max(254).safeParse(data.email);
  const note = normalizeAccessRequestNote(data.note);

  if (name.length < 2) {
    return { success: false, error: "Please enter a valid full name (at least 2 characters)." };
  }
  if (name.length > ACCESS_REQUEST_NAME_MAX_LENGTH) {
    return { success: false, error: `Please keep your name under ${ACCESS_REQUEST_NAME_MAX_LENGTH} characters.` };
  }
  if (!parsedEmail.success) {
    return { success: false, error: "Please enter a valid email address." };
  }
  const email = parsedEmail.data;
  if (note !== null && note.length > ACCESS_REQUEST_NOTE_MAX_LENGTH) {
    return { success: false, error: `Please keep your note under ${ACCESS_REQUEST_NOTE_MAX_LENGTH} characters.` };
  }

  // 1. Rate limiting
  //
  // Two *independent* budgets, and deliberately not one composite key. The address budget
  // bounds how many requests one caller can file under different addresses; it only works
  // because the email is absent from its key. The email budget bounds how often one address
  // can be submitted. `register:${email}` alone was the defect recorded in
  // `tasks/decisions/2026-09-08-rate-limit-keys-carry-no-attacker-supplied-value.md`: the
  // email is attacker-supplied, so varying it drew a fresh budget on every request, and folding
  // the IP into that key only narrows it further.
  //
  // Both are held in Postgres (`checkSharedRateLimit`), so every serverless instance spends the
  // same budget (#213). With a DATABASE_URL, a budget that cannot be read refuses the request.
  // The bucket names keep their `register` prefix from before #322; renaming them would only
  // reset every budget once.
  //
  // ceiling: many addresses still get one address budget each; MAX_OUTSTANDING_ACCESS_REQUESTS
  // bounds what that does to the approval list.
  //
  // ceiling: the email budget is global, so anyone who knows an address can keep it refused by
  // spending 5 tries a minute on it. Recorded in
  // `tasks/open/a-shared-email-budget-can-lock-out-one-invitee.md`.
  //
  // ceiling: the address budget runs only where `getClientAddress()` can return an address it is
  // allowed to believe; see that function for why a guessed address is worse than none.
  const addressLimit = await checkAddressRateLimit("register", 10, 60000, { shared: true });
  if (addressLimit.limited) return requestRefusal(addressLimit);

  const rateLimit = await checkSharedRateLimit(`register:email:${email}`, 5, 60000);
  if (!rateLimit.success) return requestRefusal(rateLimit);

  // 2. Record the request.
  //
  // The unusable password is hashed on every path, not only the one that inserts, so the
  // expensive step is the same whichever path runs. Every path past the cap then issues one
  // lookup and one write: an INSERT for a new address, a conditional UPDATE (matching nothing
  // unless the request lapsed) for an existing one. The cap is checked before the address is
  // looked up, so a full list refuses everyone alike.
  //
  // ceiling: an INSERT and a no-op UPDATE do not take identical time, so a caller timing many
  // requests could in principle still tell a new address from a known one. The scrypt hash and
  // network jitter dwarf the difference; closing it fully needs a constant-time response delay.
  //
  // ceiling: whether this request adds to the count the cap reads depends on the address, so the
  // cap can leak what the reply does not. See MAX_OUTSTANDING_ACCESS_REQUESTS.
  const passwordHash = await unusablePasswordHash();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ACCESS_REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000);

  let outcome: "created" | "renewed" | "existing" | "full";
  let entityId = email;
  try {
    if ((await countLiveAccessRequests(now)) >= MAX_OUTSTANDING_ACCESS_REQUESTS) {
      outcome = "full";
    } else {
      const existing = await findMemberByEmail(email);
      if (!existing) {
        try {
          const created = await createAccessRequest({ email, name, note, passwordHash, expiresAt });
          outcome = "created";
          entityId = created.id;
        } catch (error) {
          // A concurrent request for the same address won the insert. `email` is the only
          // unique column a new row can collide on besides its generated id.
          if (uniqueViolationOn(error, "email") === false) throw error;
          outcome = "existing";
        }
      } else {
        entityId = existing.id;
        outcome = (await renewLapsedAccessRequest({ email, name, note, expiresAt, now }))
          ? "renewed"
          : "existing";
      }
    }
  } catch (error) {
    console.error(
      "[auth] Access request could not be recorded:",
      error instanceof Error ? error.message : error
    );
    return { success: false, error: ACCESS_REQUEST_UNAVAILABLE_MESSAGE };
  }

  recordAuditLog({
    actorId: "anonymous",
    actorEmail: email,
    actorRole: "UNKNOWN",
    action: "AUTH_ACCESS_REQUESTED",
    entity: "User",
    entityId,
    details: { outcome },
  });

  if (outcome === "full") {
    return { success: false, error: ACCESS_REQUESTS_FULL_MESSAGE };
  }
  if (outcome === "created" || outcome === "renewed") {
    scheduleAfterResponse(() => alertSuperAdmins(now));
  }
  return { success: true, message: ACCESS_REQUEST_RECEIVED_MESSAGE };
}

/**
 * Ends the session and logs logout audit trail.
 *
 * Works with the database down, but then nobody can say who signed out, so there is no audit entry.
 */
export async function logoutAction(): Promise<{ success: boolean }> {
  let currentSession: SessionUser | null;
  try {
    currentSession = await getCurrentSession();
  } catch (error) {
    if (!(error instanceof SessionCheckUnavailableError)) throw error;
    // The browser keeps its cookie until this answers, so no second wait for a delete that would fail too.
    await clearSessionCookies();
    return { success: true };
  }

  if (currentSession) {
    recordAuditLog({
      actorId: currentSession.id,
      actorEmail: currentSession.email,
      actorRole: currentSession.role,
      action: "AUTH_LOGOUT",
      entity: "Auth",
      entityId: currentSession.id,
    });
  }

  await endSession();
  return { success: true };
}

/**
 * The signed-in member as every guard sees them: the live role, and only while ACTIVE.
 *
 * Read through the DAL rather than from the cookie. The admin layout decides from this
 * answer whether anyone is signed in and which tabs to draw, and every page and action
 * behind those tabs re-reads the member row.
 *
 * Throws when the member cannot be checked. The layout keeps its console on a thrown call and
 * signs out on `{ user: null }`, so an outage must never be answered as "nobody".
 */
export async function getCurrentUserAction(): Promise<{ user: SessionUser | null }> {
  return { user: await getVerifiedSession() };
}
