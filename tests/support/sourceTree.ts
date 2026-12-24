import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The one way a test lists and reads the repository's files (#154).
 *
 * Ten guards each walked `src/` themselves, with three spellings of "a source file" and their
 * own path handling. What counts as source, and what is skipped, is decided here; a guard that
 * needs another root or other extensions passes them and says why at the call.
 *
 * Paths are repo-relative with forward slashes, on every platform, and sorted. Each root is
 * listed once and each file read once per test file: Vitest runs every test file in a process of
 * its own, so nothing is shared between files and nothing needs resetting.
 */
export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** What `src/` is written in. `.json`, `.css` and the favicon are data, not source. */
export const SOURCE_EXTENSIONS: readonly string[] = ["ts", "tsx"];

/** Never source, wherever it sits: installed packages, and git's own store when a guard lists from the root. */
const SKIPPED_FOLDERS = new Set(["node_modules", ".git"]);

const listings = new Map<string, string[]>();
const texts = new Map<string, string>();

function listing(root: string): string[] {
  let files = listings.get(root);
  if (!files) {
    files = [];
    const visit = (folder: string) => {
      for (const entry of readdirSync(join(REPO_ROOT, folder), { withFileTypes: true })) {
        const path = folder === "." ? entry.name : `${folder}/${entry.name}`;
        if (entry.isDirectory()) {
          if (!SKIPPED_FOLDERS.has(entry.name)) visit(path);
        } else if (entry.isFile()) files!.push(path);
      }
    };
    visit(root);
    files.sort();
    listings.set(root, files);
  }
  return files;
}

/**
 * Every file under `root` with one of `extensions`. `root` is a repo-relative folder such as
 * `"src"`, or `"."` for the whole repository.
 *
 * Throws when it finds none. A scan of nothing passes every assertion made about its results, so
 * a moved folder or a mistyped extension has to fail here. That is the floor, not the check: each
 * guard still asserts that it found the particular thing it exists to look at.
 */
export function repoFiles(root: string, extensions: readonly string[] = SOURCE_EXTENSIONS): string[] {
  const wanted = new Set(extensions);
  const files = listing(root).filter((path) => wanted.has(path.slice(path.lastIndexOf(".") + 1)));
  if (files.length === 0) {
    throw new Error(`repoFiles("${root}") found no .${extensions.join(", .")} file: has the folder moved?`);
  }
  return files;
}

/** Every `.ts` and `.tsx` file under `src/`. */
export function sourceFiles(): string[] {
  return repoFiles("src");
}

/** The text of a repo-relative file, read once. `latin1` is for scanning a PDF's bytes as text. */
export function readRepoFile(path: string, encoding: "utf8" | "latin1" = "utf8"): string {
  const key = `${encoding}:${path}`;
  let text = texts.get(key);
  if (text === undefined) {
    text = readFileSync(join(REPO_ROOT, path), encoding);
    texts.set(key, text);
  }
  return text;
}
