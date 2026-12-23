import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { invokedAs } from "../../scripts/lib/invokedAs.mjs";

/**
 * One rule for "was this script run directly", in `scripts/lib/invokedAs.mjs`. Two scripts cannot
 * import it and carry a copy; this keeps each copy the same rule, by running it. Each of the three
 * older scripts had a looser check of its own until 2026-12-23.
 */

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const source = (script: string) => readFileSync(resolve(ROOT, script), "utf8").replace(/\r\n/g, "\n");

const COPIES = ["scripts/commit-msg.mjs", "scripts/ledger-issues.mjs"];
const COPY = /^const invokedAs = \(script\) => \{\n[\s\S]*?\n\};$/m;
type Process = { argv: (string | undefined)[]; platform: string };
/** The copy in `script`, run against a stand-in for `process`. */
const copyIn = (script: string) => {
  const block = COPY.exec(source(script))?.[0];
  if (!block) throw new Error(`${script} has no inline invokedAs`);
  return { block, run: new Function("process", `${block}\nreturn invokedAs;`) as (process: Process) => (script: string) => boolean };
};

const PATHS = [
  "D:\\Dev\\Repos\\pet-shelter\\scripts\\commit-msg.mjs",
  "/home/runner/work/pet-shelter/scripts/commit-msg.mjs",
  "/home/runner/work/pet-shelter/scripts/ledger-issues.mjs",
  "D:/tools/myscripts/commit-msg.mjs",
  "D:/Dev/Repos/pet-shelter/Scripts/Commit-Msg.mjs",
  "/repo/scripts/commit-msg.mjs.bak",
  "scripts/commit-msg.mjs",
  undefined,
];

describe("the check for whether a script was run directly", () => {
  it("is not fooled by a longer directory name, and ignores case only where the file system does", () => {
    const at = (path: string, platform: string) => invokedAs("scripts/commit-msg.mjs", { argv: ["node", path], platform });
    expect(at("D:/tools/myscripts/commit-msg.mjs", "win32")).toBe(false);
    expect(at("D:\\repo\\Scripts\\commit-msg.mjs", "win32")).toBe(true);
    expect(at("/repo/Scripts/commit-msg.mjs", "darwin")).toBe(true);
    expect(at("/repo/Scripts/commit-msg.mjs", "linux")).toBe(false);
    expect(at("/repo/scripts/commit-msg.mjs", "linux")).toBe(true);
  });

  it.each(COPIES)("is the same rule in the copy %s keeps", (script) => {
    const { run } = copyIn(script);
    for (const platform of ["win32", "darwin", "linux"]) {
      for (const path of PATHS) {
        const stand = { argv: ["node", path], platform };
        for (const asked of COPIES) expect([platform, path, asked, run(stand)(asked)]).toEqual([platform, path, asked, invokedAs(asked, stand)]);
      }
    }
  });

  it("is one text in both copies, and each script asks it for its own path", () => {
    const [first, second] = COPIES.map((script) => copyIn(script).block);
    expect(first).toBe(second);
    for (const script of COPIES) expect(source(script)).toContain(`invokedAs("${script}")`);
  });

  it.each([...COPIES, "scripts/check-doc-invariants.mjs"])("is the only reading of argv[1] in %s", (script) => {
    const text = source(script);
    const outside = COPIES.includes(script) ? text.replace(COPY, "") : text;
    expect(outside).not.toContain("argv[1]");
    expect(text).toContain("invokedAs(");
  });

  it("is imported where nothing forbids it", () => {
    expect(source("scripts/check-doc-invariants.mjs")).toContain('from "./lib/invokedAs.mjs"');
  });
});
