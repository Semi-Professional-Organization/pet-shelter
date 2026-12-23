/**
 * What changed in a working tree since the last tool call, for the two drift hooks:
 * `.claude/hooks/agent-guard.mjs` and `.codex/hooks/drift-log.mjs`. Each hook writes its own log in
 * its own line format; this is the part they share.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** @param {number[]} [allow] exit codes that are an answer, not a failure */
function git(cwd, args, allow = [0]) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 10000,
      maxBuffer: 64 * 1024 * 1024,
      // Other processes write this index. Without this, `git status` takes index.lock to refresh it.
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    });
  } catch (error) {
    if (allow.includes(error.status)) return error.stdout;
    throw error;
  }
}

/**
 * Keeps the paths a merge in progress did not bring in by itself. A path is the merge's own work
 * when it is staged, untouched since, and holds what git's automatic merge of the two sides holds,
 * so a resolved conflict or a later edit still counts as the session's.
 *
 * ceiling: needs MERGE_HEAD, so a squash merge, a rebase and a cherry-pick are recorded in full, and
 * only the first head of an octopus merge is known. Any failure keeps every path.
 */
function withoutMerged(root, records) {
  try {
    // Exit code 1 is a merge with conflicts; the tree is on the first line either way.
    const tree = git(root, ["merge-tree", "--write-tree", "HEAD", "MERGE_HEAD"], [0, 1]).split("\n")[0];
    const differs = new Set(git(root, ["diff-index", "--cached", "--no-renames", "--name-only", "-z", tree]).split("\0"));
    return records.filter(({ path, status }) => status[1] !== " " || differs.has(path));
  } catch {
    return records;
  }
}

/**
 * The paths that changed since the snapshot in the file `state`, which is then replaced. A path that
 * left `git status` (reverted, deleted, committed) comes back once more, with `gone` set. The first
 * call only takes the snapshot: the tree may already hold another session's work.
 *
 * @param {string} cwd any folder of the checkout
 * @param {string} state
 * @returns {{ path: string, status: string, gone?: boolean }[]}
 */
export function driftChanges(cwd, state) {
  const [root, mergeHead] = git(cwd, ["rev-parse", "--show-toplevel", "--git-path", "MERGE_HEAD"]).split(/\r?\n/);
  let snapshot = git(root, ["status", "--porcelain=v1", "-z", "-uall", "--no-renames"])
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const path = record.slice(3);
      // A second edit to a changed file keeps its status, so time and size tell it apart.
      const stats = statSync(join(root, path), { throwIfNoEntry: false });
      return { path, status: record.slice(0, 2), mtime: stats?.mtimeMs ?? 0, size: stats?.size ?? 0 };
    });
  if (existsSync(resolve(cwd, mergeHead))) snapshot = withoutMerged(root, snapshot);

  let previous = null;
  try {
    previous = JSON.parse(readFileSync(state, "utf8") || "[]");
  } catch {
    // No snapshot yet, or one that cannot be read: either way there is nothing to compare with.
  }
  writeFileSync(state, JSON.stringify(snapshot));
  if (!previous) return [];

  const before = new Map(previous.map((record) => [record.path, record]));
  const now = new Set(snapshot.map(({ path }) => path));
  return [
    ...snapshot.filter((record) => {
      const old = before.get(record.path);
      return !old || old.status !== record.status || old.mtime !== record.mtime || old.size !== record.size;
    }),
    ...previous.filter(({ path }) => !now.has(path)).map((record) => ({ ...record, gone: true })),
  ];
}
