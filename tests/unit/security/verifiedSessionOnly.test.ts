import { describe, it, expect } from "vitest";
import { readRepoFile, repoFiles } from "../../support/sourceTree";

/**
 * Authorization reads the verified session, never the raw one.
 *
 * `getCurrentSession()` says who signed in up to 24 hours ago; `readStaffSession()` and the library's
 * own `getSession()` do the same one and two levels down. `getVerifiedSession()` (the DAL) re-reads the
 * member's status and role, which is the only thing that makes a suspension by hand, a deletion or a
 * demotion take effect before then. Every raw read outside the security layer is a place where a
 * suspended member can still act — the transparency and FAQ actions were eleven such places until
 * 2026-09-18.
 *
 * `tests/unit/serverActionAuth.test.ts` cannot see this: it checks that an action calls an
 * authorization helper, not where that helper's session came from.
 */

/**
 * The raw readers, and `getStaffAuth`, which hands out the library and every reader in it. Matched as
 * names rather than calls, so an aliased import (`getCurrentSession as readSession`) is still caught
 * by the line that imports it.
 */
const RAW_READERS = ["getCurrentSession", "readStaffSession", "startStaffSession", "getStaffAuth", "getSession"] as const;
type RawReader = (typeof RAW_READERS)[number];

/**
 * Every file that may name a raw reader, each pinned to its exact number of references — import lines
 * included, so an aliased import or a second reader added to an allowed file changes a count and fails
 * here. The allowance cannot quietly widen. A comment naming a reader counts too; update the number
 * with the reason.
 */
const ALLOWED: Record<string, { references: Partial<Record<RawReader, number>>; reason: string }> = {
  "src/lib/server/auth.ts": {
    // The definitions, one `getSession` call, and five uses of the auth object.
    references: { readStaffSession: 1, startStaffSession: 1, getStaffAuth: 6, getSession: 1 },
    reason: "keeps the sessions; it says who somebody is and decides nothing about what they may do.",
  },
  "src/lib/security/session.ts": {
    // The definition and one comment; the other two are one import and one call each.
    references: { getCurrentSession: 2, readStaffSession: 2, startStaffSession: 2 },
    reason: "turns this browser's cookie into who it names.",
  },
  "src/lib/security/dal.ts": {
    // One import, one call and one comment.
    references: { getCurrentSession: 3 },
    reason: "re-reads the member's row before it vouches for them: this is where a raw session becomes a verified one.",
  },
  "src/actions/auth.ts": {
    // One import and one call. getCurrentUserAction read the raw session too until 2026-10-19,
    // and the admin layout drew its tabs from that answer.
    references: { getCurrentSession: 2 },
    reason: "logoutAction names the actor in its audit row before ending the session, and grants nothing.",
  },
  "src/proxy.ts": {
    // One import and one call.
    references: { readStaffSession: 2 },
    reason:
      "an early status for /admin/members; the page re-checks with getVerifiedSession and " +
      "every member action with requirePermission.",
  },
};

/**
 * Wider than the shared default on purpose: `tsconfig.json` has `allowJs` on, so a `.js` or `.jsx`
 * file under `src/` is compiled and importable like any other, and a raw session read in one must
 * not escape this guard. `src/` holds none today, which is why the first case below pins the list
 * to the compiler option instead of to a file.
 */
const SCANNED_EXTENSIONS = ["ts", "tsx", "js", "jsx"];

const files = repoFiles("src", SCANNED_EXTENSIONS).map((file) => ({ file, text: readRepoFile(file) }));

/** How often a file names each raw reader, leaving out the ones it does not. */
function rawReadersIn(text: string): Partial<Record<RawReader, number>> {
  return Object.fromEntries(
    RAW_READERS.map((name) => [name, text.match(new RegExp(`\\b${name}\\b`, "g"))?.length ?? 0] as const).filter(
      ([, count]) => count > 0
    )
  );
}

describe("session source for authorization", () => {
  it("scans JavaScript too while the compiler accepts it under src/", () => {
    // Fails when someone narrows the list back to TypeScript with `allowJs` still on. If the
    // option is ever turned off, this case and the two extensions can go together.
    expect(readRepoFile("tsconfig.json")).toMatch(/"allowJs":\s*true/);
    expect(SCANNED_EXTENSIONS).toEqual(expect.arrayContaining(["js", "jsx"]));
  });

  it("reads the raw session only in the allowed files", () => {
    const readers = files.filter(({ text }) => Object.keys(rawReadersIn(text)).length > 0).map(({ file }) => file);

    // Exact, so a scan that has stopped matching fails instead of passing vacuously.
    expect(readers.sort()).toEqual(Object.keys(ALLOWED).sort());
  });

  it.each(Object.entries(ALLOWED))("%s references each raw reader exactly as often as allowed", (file, allowance) => {
    const text = files.find((source) => source.file === file)?.text ?? "";

    expect(rawReadersIn(text)).toEqual(allowance.references);
  });
});

/**
 * Better Auth's HTTP handler would accept a sign-in that skips the limits, the audit log and the
 * published-password refusal in `loginAction`. So the library has one importer, and the app no route
 * that could serve it.
 */
describe("the library's own HTTP routes are not served", () => {
  const IMPORTS_LIBRARY = /["']better-auth(\/[^"']*)?["']/;
  const appFiles = files.filter(({ file }) => file.startsWith("src/app/"));

  /** The path a route file answers on: a `(group)` folder is not part of it. */
  const servedPath = (file: string) =>
    file
      .replace(/^src\/app/, "")
      .replace(/\/\([^/]+\)/g, "")
      .replace(/\/route\.[jt]sx?$/, "");

  it("only src/lib/server/auth.ts imports the library", () => {
    expect(files.filter(({ text }) => IMPORTS_LIBRARY.test(text)).map(({ file }) => file)).toEqual([
      "src/lib/server/auth.ts",
    ]);
  });

  it("nothing under src/app reaches the library", () => {
    const reaching = appFiles.filter(({ text }) => IMPORTS_LIBRARY.test(text) || /\bgetStaffAuth\b/.test(text));

    expect(appFiles.length).toBeGreaterThan(0);
    expect(reaching.map(({ file }) => file)).toEqual([]);
  });

  it("no route answers under /api/auth", () => {
    const routes = appFiles.filter(({ file }) => /\/route\.[jt]sx?$/.test(file)).map(({ file }) => servedPath(file));

    // The scan sees real routes, and would see this one.
    expect(routes).toContain("/api/upload");
    expect(servedPath("src/app/(admin)/api/auth/[...all]/route.ts")).toBe("/api/auth/[...all]");
    expect(routes.filter((path) => /^\/api\/auth(\/|$)/.test(path))).toEqual([]);
  });
});
