import { NextResponse, type NextRequest } from "next/server";
import { STAFF_SESSION_COOKIE_NAME, readStaffSession, type StaffSession } from "@/lib/server/auth";
import { canOpenAdminSection, type AdminSectionHref } from "@/lib/security/adminSections";
import { USER_STATUSES, type Role } from "@/lib/security/permissions";
import { EMAIL_BRAND, EMAIL_TONE } from "@/lib/presentation/emailTokens";
import { FORBIDDEN_COPY } from "@/lib/presentation/accessDenialCopy";
import { escapeHtml } from "@/lib/presentation/escapeHtml";

/**
 * Pre-render authorization for privileged admin routes.
 *
 * This exists for one reason: HTTP status. A page that calls `forbidden()`
 * renders the 403 UI, but the response has already begun streaming as a 200 and
 * Next.js cannot change the status once headers are sent -- see the "Status
 * Codes" section of the bundled Next.js loading docs. The check has to run
 * before the response streams to produce a real 403, and proxy is where that
 * happens.
 *
 * It is a status layer, not the security boundary. The page and every server
 * action guard themselves independently. Deleting this file would cost the
 * correct status code, not the protection. So whenever this cannot answer with
 * certainty, it lets the request through to the page.
 *
 * Scope is deliberately one route. Each guarded page load reads the session
 * once more, and Server Functions also POST to the route they are used on, so
 * a route-level permission would wrongly reject legitimate actions (a Volunteer
 * Coordinator sending a test email from /admin/settings, say). Route data is
 * guarded at its source instead.
 *
 * Proxy runs on the Node.js runtime in Next 16, so the real session store and
 * permission matrix are used here rather than reimplemented.
 */

/**
 * Sections that must answer with an accurate status before rendering. Who may open
 * one is the section table's answer (`adminSections.ts`), the one its nav tab and
 * page gate give, so the three cannot drift.
 */
const GUARDED_SECTIONS: AdminSectionHref[] = ["/admin/members"];

/**
 * Returns a document response, which is the documented way to produce a status
 * from proxy ("Producing a response", proxy.md).
 *
 * Two alternatives were considered and rejected on the docs:
 *
 * - Serving a different response to client-side navigations. Not possible:
 *   Next strips `rsc`, `next-router-state-tree` and `next-router-prefetch` from
 *   `request.headers` in proxy specifically "to prevent accidentally handling
 *   an RSC request differently than the HTML request as both need to align"
 *   (proxy.md). There is no supported way to branch on request kind here.
 * - `NextResponse.rewrite(url, { status })` to reuse app/forbidden.tsx. The
 *   docs never give `rewrite` an init, and the rewrite branch in
 *   next/dist/server/lib/router-utils/resolve-routes.js returns no statusCode,
 *   so the status is silently dropped and you are back to a 200.
 *
 * The residual gap — a client-side navigation receiving HTML — is reachable
 * where the nav is behind: it draws its tabs when the console loads, so a member
 * demoted since then is still offered the tab and refused here.
 */

function forbiddenResponse(): NextResponse {
  // Deliberately minimal: this is a network-boundary rejection, and the styled
  // in-app equivalent is src/app/forbidden.tsx, whose words it shares.
  //
  // Colours come from the email hex mirror rather than literals. This document
  // is assembled outside the CSS pipeline, so it cannot use the design-system
  // custom properties -- emailTokens is the sanctioned mirror of those tokens
  // for exactly that situation, and it keeps this page in step with the palette
  // instead of freezing a copy of it.
  const body = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(FORBIDDEN_COPY.label)}</title>
</head>
<body style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;background:${EMAIL_BRAND.muted};color:${EMAIL_BRAND.foreground}">
<main style="max-width:32rem;padding:2rem;text-align:center">
<p style="font-size:.75rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${EMAIL_TONE.danger.text};margin:0 0 .5rem">${escapeHtml(FORBIDDEN_COPY.label)}</p>
<h1 style="font-size:1.5rem;margin:0 0 .75rem">${escapeHtml(FORBIDDEN_COPY.heading)}</h1>
<p style="font-size:.875rem;color:${EMAIL_BRAND.mutedForeground};margin:0 0 1.5rem">${escapeHtml(FORBIDDEN_COPY.body)}</p>
<a href="${escapeHtml(FORBIDDEN_COPY.backHref)}" style="font-size:.75rem;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:${EMAIL_BRAND.foreground};border:1px solid ${EMAIL_BRAND.border};padding:.6rem 1rem;text-decoration:none">${escapeHtml(FORBIDDEN_COPY.backLabel)}</a>
</main>
</body>
</html>`;

  return new NextResponse(body, {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  const section = GUARDED_SECTIONS.find(
    (href) => pathname === href || pathname.startsWith(`${href}/`)
  );
  if (!section) return NextResponse.next();

  // Page requests only. A Server Function POSTs to the route it is used on and answers
  // for itself, through the DAL, with a refusal its caller can read. A redirect in its
  // place had the browser re-POST to the sign-in page, which answered "Server Action not
  // found"; the 403 document is no more readable to it.
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();

  const cookieValue = request.cookies.get(STAFF_SESSION_COOKIE_NAME)?.value;

  // Nobody signed in: the sign-in form, as the section gates answer (`refuseMissingSession`).
  if (!cookieValue) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  let session: StaffSession | null;
  try {
    session = await readStaffSession(cookieValue);
  } catch {
    // The database is down. The page cannot check them either, and refuses with a reason.
    return NextResponse.next();
  }

  // A cookie nobody will honour: expired, deleted, tampered with, or a member who is suspended. The
  // page answers with the 401 page, which says what to do.
  if (session?.status !== USER_STATUSES.ACTIVE) return NextResponse.next();

  // The table resolves deprecated aliases, so a stored "ADMIN" still opens what a Super Admin can.
  if (!canOpenAdminSection(session.role as Role, section)) {
    return forbiddenResponse();
  }

  return NextResponse.next();
}

export const config = {
  // Scoped to the guarded routes so static assets, images and every other page
  // bypass this entirely.
  matcher: ["/admin/members", "/admin/members/:path*"],
};
