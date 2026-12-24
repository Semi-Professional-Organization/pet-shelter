import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { REPO_ROOT, readRepoFile, repoFiles, sourceFiles } from "../support/sourceTree";

// The real module, with its reads counted.
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, readFileSync: vi.fn(actual.readFileSync) };
});

/** Committed with a `node_modules` of its own, so no case depends on what is installed at the root. */
const FIXTURE = "tests/fixtures/sourceTree";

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
    expect(repoFiles(".", ["mts"])).toContain("vitest.config.mts");
    // An extension is the text after the last dot: `.ts` does not take in `.mts`.
    expect(repoFiles(FIXTURE, ["mts"])).toEqual([`${FIXTURE}/module.mts`]);
    expect(repoFiles(FIXTURE, ["ts"])).not.toContain(`${FIXTURE}/module.mts`);
  });

  it("never descends into node_modules", () => {
    expect(existsSync(join(REPO_ROOT, FIXTURE, "node_modules/installed/index.ts"))).toBe(true);
    expect(repoFiles(FIXTURE, ["ts"])).toEqual([`${FIXTURE}/kept.ts`, `${FIXTURE}/nested/kept.ts`]);
  });

  it("refuses a folder that holds no such file, instead of returning an empty list", () => {
    expect(() => repoFiles("src", ["rs"])).toThrow(/found no \.rs file/);
    expect(() => repoFiles("no-such-folder")).toThrow();
  });

  it("reads a file by its repo-relative path, and from the disk only once", () => {
    vi.mocked(readFileSync).mockClear();

    expect(readRepoFile("tests/support/sourceTree.ts")).toContain("export function repoFiles");
    expect(readRepoFile("tests/support/sourceTree.ts")).toContain("export function repoFiles");
    expect(readFileSync).toHaveBeenCalledTimes(1);
  });
});
