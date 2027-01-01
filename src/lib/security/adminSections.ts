/**
 * The admin console's sections: where each one lives, what the nav calls it, and
 * which permissions open it.
 *
 * One table for the three questions that used to be answered separately: which tabs
 * a role sees (`src/app/admin/layout.tsx`), where a member lands on entering the
 * console (`src/app/admin/page.tsx`), and whether a section's page renders for them
 * (`requireAdminSection` in `adminSectionGate.ts`). Answered from different lists,
 * they drifted: every sign-in went to `/admin/pets` whatever the role, so a new STAFF
 * account's first screen was a page it can never open (observed in production on
 * 2026-10-19).
 *
 * A section admits a role that holds ANY of its permissions. The settings page is
 * why: a Super Admin edits the configuration there and a Volunteer Coordinator only
 * sends a test email, so requiring the write permission alone would shut the
 * coordinator out of work it legitimately has.
 *
 * Every section names its permissions; there is no "shown to everyone" entry. The
 * nav once had a `permissions: null` opt-out, used once, for a "Community Bulletins"
 * tab that pointed at the PUBLIC /bulletins page and so sent every role, Volunteer
 * included, to a page whose "editing" wrote to their own browser.
 *
 * Deliberately free of `next/*` and `node:*` imports, like `permissions.ts`, so the
 * client nav can evaluate it.
 */

import { PERMISSIONS, roleHasPermission, type Permission } from "./permissions";

/** The sidebar's groups, in the order it shows them. */
const GROUPS = ["Animals", "Money", "Website", "Admin"] as const;

type AdminSectionGroup = (typeof GROUPS)[number];

interface AdminSectionDefinition {
  href: `/admin/${string}`;
  /** One to three words, so the sidebar can be scanned. */
  label: string;
  group: AdminSectionGroup;
  permissions: readonly Permission[];
}

/** In navigation order. */
const SECTIONS = [
  { href: "/admin/pets", label: "Pets", group: "Animals", permissions: [PERMISSIONS.MANAGE_PETS] },
  {
    href: "/admin/applications",
    label: "Applications",
    group: "Animals",
    permissions: [PERMISSIONS.VIEW_APPLICATIONS],
  },
  {
    href: "/admin/donations",
    label: "Donations",
    group: "Money",
    permissions: [PERMISSIONS.RECONCILE_SPONSORSHIPS],
  },
  { href: "/admin/transparency", label: "Transparency", group: "Money", permissions: [PERMISSIONS.MANAGE_CONTENT] },
  { href: "/admin/bulletins", label: "Bulletins", group: "Website", permissions: [PERMISSIONS.MANAGE_CONTENT] },
  { href: "/admin/faqs", label: "FAQs", group: "Website", permissions: [PERMISSIONS.MANAGE_CONTENT] },
  { href: "/admin/members", label: "Staff", group: "Admin", permissions: [PERMISSIONS.MANAGE_MEMBERS] },
  { href: "/admin/audit", label: "Audit Log", group: "Admin", permissions: [PERMISSIONS.VIEW_AUDIT_LOG] },
  {
    href: "/admin/settings",
    label: "Settings",
    group: "Admin",
    permissions: [PERMISSIONS.MANAGE_SETTINGS, PERMISSIONS.SEND_SHELTER_EMAIL],
  },
] as const satisfies readonly AdminSectionDefinition[];

export type AdminSectionHref = (typeof SECTIONS)[number]["href"];

export type AdminSection = AdminSectionDefinition & { href: AdminSectionHref };

export const ADMIN_SECTIONS: readonly AdminSection[] = SECTIONS;

/**
 * Takes the role exactly as stored. `roleHasPermission` resolves the
 * deprecated aliases itself and fails closed, which normalising first would undo:
 * `normalizeRole` folds VOLUNTEER onto STAFF, and STAFF opens a section a VOLUNTEER
 * cannot.
 */
function opens(role: string | null | undefined, section: AdminSection): boolean {
  return section.permissions.some((permission) => roleHasPermission(role, permission));
}

/** True when `role` holds a permission that opens `href`. */
export function canOpenAdminSection(role: string | null | undefined, href: AdminSectionHref): boolean {
  const section = ADMIN_SECTIONS.find((candidate) => candidate.href === href);
  return section !== undefined && opens(role, section);
}

/** The sections `role` can open, in navigation order. */
export function adminSectionsFor(role: string | null | undefined): AdminSection[] {
  return ADMIN_SECTIONS.filter((section) => opens(role, section));
}

/** `sections` under their group headings, without the groups that have none of them. */
export function groupAdminSections(
  sections: readonly AdminSection[]
): { label: AdminSectionGroup; sections: AdminSection[] }[] {
  return GROUPS.map((label) => ({
    label,
    sections: sections.filter((section) => section.group === label),
  })).filter((group) => group.sections.length > 0);
}

/**
 * Tried first when choosing a landing section, ahead of the navigation order. By that order
 * alone a Content Editor would land on Transparency, because Money comes before Website.
 */
const LANDING_FIRST: readonly AdminSectionHref[] = ["/admin/pets", "/admin/applications", "/admin/faqs"];

/** The section `role` lands on when it enters the console, or null when it can open none. */
export function adminHomeFor(role: string | null | undefined): AdminSectionHref | null {
  return (
    LANDING_FIRST.find((href) => canOpenAdminSection(role, href)) ?? adminSectionsFor(role)[0]?.href ?? null
  );
}
