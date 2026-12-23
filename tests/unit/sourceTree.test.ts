import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, readRepoFile, repoFiles, sourceFiles } from "../support/sourceTree";

/**
 * The file listing every source-scanning guard shares (#154). A fault here is a fault in all of
 * them at once, and most of them expect an empty list of offenders, which a listing that lost
 * files also produces.
 */
describe("the shared source listing", () => {
  it("lists src/ as repo-relative paths with forward slashes, files only", () => {
    const files = sourceFiles();

    expect(files.length).toBeGreaterThan(250);
    expect(files).toContain("src/app/layout.tsx");
    expect(files).toContain("src/lib/server/prisma.ts");
    expect(files.filter((file) => !/^src\/[^\\]+\.tsx?$/.test(file))).toEqual([]);
    expect(files.filter((file) => !existsSync(join(REPO_ROOT, file)))).toEqual([]);
  });

  it("lists each file once, in a fixed order", () => {
    const files = sourceFiles();

    expect(new Set(files).size).toBe(files.length);
    expect(files).toEqual([...files].sort());
  });

  it("leaves out what is not source by default, and includes it when asked", () => {
    expect(sourceFiles()).not.toContain("src/data/pets.json");
    expect(repoFiles("src", ["json"])).toContain("src/data/pets.json");
    // An extension is the text after the last dot: `.ts` does not take in `.mts`.
    expect(repoFiles(".", ["ts"]).filter((file) => file.endsWith(".mts"))).toEqual([]);
    expect(repoFiles(".", ["mts"])).toContain("vitest.config.mts");
  });

  it("never descends into node_modules", () => {
    // The repo root holds one with thousands of `.ts` files; listing from there reaches it.
    expect(existsSync(join(REPO_ROOT, "node_modules"))).toBe(true);
    expect(repoFiles(".", ["ts"]).filter((file) => file.includes("node_modules"))).toEqual([]);
  });

  it("refuses a folder that holds no such file, instead of returning an empty list", () => {
    expect(() => repoFiles("src", ["rs"])).toThrow(/found no \.rs file/);
    expect(() => repoFiles("no-such-folder")).toThrow();
  });

  it("reads a file by its repo-relative path", () => {
    expect(readRepoFile("tests/support/sourceTree.ts")).toContain("export function repoFiles");
    expect(readRepoFile("tests/support/sourceTree.ts")).toBe(readRepoFile("tests/support/sourceTree.ts"));
  });
});
