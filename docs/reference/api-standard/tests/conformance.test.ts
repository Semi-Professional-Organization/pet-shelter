import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lint, parseExemptions } from "../conformance";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "conformance-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A POST with no Idempotency-Key handling, which breaks C9 and nothing else. */
function postRoute(name: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "route.ts"), "export async function POST() {}\n");
  return relative(process.cwd(), join(dir, "route.ts")).replace(/\\/g, "/");
}

const exemption = (route: string, rule = "C9") => ({ route, rule, reason: "replay-safe already" });

describe("lint", () => {
  it("reports a finding that nothing exempts", () => {
    postRoute("things");

    const result = lint([root], []);

    expect(result.scanned).toEqual([{ target: root, count: 1 }]);
    expect(result.findings.map((f) => f.rule)).toEqual(["C9"]);
    expect(result.exempted).toEqual([]);
  });

  it("moves an exempted finding out of the findings, keeping the reason", () => {
    const route = postRoute("things");

    const result = lint([root], [exemption(route)]);

    expect(result.findings).toEqual([]);
    expect(result.exempted).toMatchObject([{ rule: "C9", reason: "replay-safe already" }]);
    expect(result.stale).toEqual([]);
  });

  it("exempts only the named route and rule", () => {
    const route = postRoute("things");
    postRoute("others");

    const result = lint([root], [exemption(route)]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].file).toContain("others");
  });

  it("returns an exemption that matches no finding as stale", () => {
    const route = postRoute("things");
    const unused = exemption(route, "C5");

    const result = lint([root], [unused]);

    expect(result.stale).toEqual([unused]);
    expect(result.findings.map((f) => f.rule)).toEqual(["C9"]);
  });

  it("finds nothing to report in the kit's own route handlers", () => {
    const result = lint(["docs/reference/api-standard/app"], []);

    expect(result.scanned[0].count).toBeGreaterThan(0);
    expect(result.findings).toEqual([]);
  });
});

describe("parseExemptions", () => {
  const valid = exemption("src/app/api/upload/route.ts");

  it("accepts a well-formed list", () => {
    expect(parseExemptions(JSON.stringify([valid]))).toEqual([valid]);
  });

  it.each([
    ["is not a list", {}, /array/],
    ["has no reason", [{ route: valid.route, rule: "C9" }], /reason/],
    ["has a blank reason", [{ ...valid, reason: "  " }], /reason/],
    ["has no route", [{ rule: "C9", reason: "x" }], /route/],
    ["names a rule the linter does not have", [{ ...valid, rule: "C99" }], /C99/],
    ["repeats a route and rule", [valid, valid], /twice/],
  ])("rejects a file that %s", (_label, content, message) => {
    expect(() => parseExemptions(JSON.stringify(content))).toThrow(message);
  });
});

// Run as CI runs it. A script that never reached `main` would exit 0 having checked nothing.
describe("the command line", () => {
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "docs/reference/api-standard/conformance.ts", ...args],
      { encoding: "utf8" }
    );

  const exemptionFile = (content: unknown): string => {
    const file = join(root, "exemptions.json");
    writeFileSync(file, JSON.stringify(content));
    return file;
  };

  it("exits 1 on an error finding", () => {
    postRoute("things");

    const result = run(root);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("ERROR  C9");
  });

  it("still runs when the script is reached through a linked directory", () => {
    postRoute("things");
    const real = join(root, "real");
    const linked = join(root, "linked");
    mkdirSync(real);
    copyFileSync("docs/reference/api-standard/conformance.ts", join(real, "conformance.ts"));
    // A junction needs no extra rights on Windows; elsewhere the type is ignored.
    symlinkSync(real, linked, "junction");

    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", join(linked, "conformance.ts"), join(root, "things")],
      { encoding: "utf8" }
    );
    unlinkSync(linked);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("ERROR  C9");
  });

  it("exits 0 when the finding is exempted, and prints the reason", () => {
    const route = postRoute("things");

    const result = run("--exemptions", exemptionFile([exemption(route)]), root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("replay-safe already");
  });

  it("exits 1 on a stale exemption", () => {
    const file = exemptionFile([exemption("src/app/api/gone/route.ts")]);

    const result = run("--exemptions", file, "docs/reference/api-standard/app");

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("STALE");
  });

  it("exits 2 on an exemption with no reason", () => {
    const file = exemptionFile([{ route: "a/route.ts", rule: "C9" }]);

    const result = run("--exemptions", file, root);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("reason");
  });
});
