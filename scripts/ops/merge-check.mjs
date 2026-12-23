#!/usr/bin/env node

/**
 * Checks a merge commit that was finished after a conflict.
 *
 * The commit may differ from the merge that git makes by itself only in the paths
 * that had a conflict. Another difference is usually a change that somebody staged
 * before `git merge --continue`.
 *
 * Usage: node scripts/ops/merge-check.mjs [<commit>]   (default: HEAD)
 * Exit:  0 the check passes, 1 the check fails, 2 the check could not run.
 */

import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MAX_GIT_OUTPUT = 256 * 1024 * 1024;
const STOP_RULE = "Do not push, amend or reset the commit. Stop and report.";

export class CheckCannotRun extends Error {}

function git(args, cwd, okStatuses = [0]) {
	const result = spawnSync("git", args, {
		cwd,
		encoding: "utf8",
		maxBuffer: MAX_GIT_OUTPUT,
		stdio: ["ignore", "pipe", "pipe"],
	});
	if (result.error) throw new CheckCannotRun(`git ${args[0]} did not start: ${result.error.message}`);
	if (!okStatuses.includes(result.status)) {
		throw new CheckCannotRun(`git ${args.join(" ")} failed (exit ${result.status}): ${result.stderr.trim()}`);
	}
	return result.stdout;
}

/** The tree of the automatic merge, and the paths that had a conflict in it. */
export function parseMergeTree(output) {
	const fields = output.split("\0");
	const tree = fields[0];
	if (!/^[0-9a-f]{40,64}$/.test(tree)) throw new CheckCannotRun("git merge-tree printed no tree id");
	const end = fields.indexOf("", 1);
	const directories = [];
	// Git reports the displaced file under a temporary name. Its original
	// path is the second path in the structured file/directory record.
	for (let i = end + 1; end >= 0 && fields[i]; ) {
		const count = Number(fields[i]);
		if (!Number.isSafeInteger(count) || count < 0) throw new CheckCannotRun("Invalid merge-tree record");
		if (count === 2 && fields[i + 3] === "CONFLICT (file/directory)") directories.push(fields[i + 2]);
		i += count + 3;
	}
	return { tree, conflicted: fields.slice(1, end === -1 ? fields.length : end), directories };
}

export function checkMerge(commit = "HEAD", cwd = process.cwd()) {
	// Both commands below print paths from the top of the repository only when they run there.
	const top = git(["rev-parse", "--show-toplevel"], cwd).trim();
	const sha = git(["rev-parse", "--verify", "--end-of-options", `${commit}^{commit}`], top).trim();
	const parents = git(["rev-list", "--parents", "-n", "1", sha], top).trim().split(" ").slice(1);
	if (parents.length !== 2) {
		throw new CheckCannotRun(`${commit} has ${parents.length} parent(s). The check needs a merge of two commits.`);
	}

	// Exit 1 means the automatic merge had a conflict, which is the usual case here.
	// `git merge` read .gitattributes from the first parent, not from the merge result.
	// So a merge rule that the merge brings in, such as merge=union, does not apply.
	const { tree, conflicted, directories } = parseMergeTree(
		git(
			[`--attr-source=${parents[0]}`, "merge-tree", "--write-tree", "--name-only", "-z", parents[0], parents[1]],
			top,
			[0, 1],
		),
	);
	// The two flags stop a user setting from hiding a path.
	const differing = git(
		["diff", "--name-only", "--no-renames", "--no-relative", "--ignore-submodules=none", "-z", tree, sha],
		top,
	)
		.split("\0")
		.filter(Boolean);

	const allowed = new Set(conflicted);
	for (const dir of directories) {
		// Keeping the file or discarding both sides removes the whole directory.
		// Keeping the directory does not authorize arbitrary edits beneath it.
		if (git(["ls-tree", "-d", "-z", sha, "--", ":(literal)" + dir], top)) continue;
		allowed.add(dir);
		for (const path of differing) if (path.startsWith(dir + "/")) allowed.add(path);
	}
	return { conflicted, unexpected: differing.filter((path) => !allowed.has(path)) };
}

function main(argv) {
	try {
		const { conflicted, unexpected } = checkMerge(argv[0]);
		if (unexpected.length === 0) {
			console.log("OK: the commit differs from the automatic merge only in paths that had a conflict.");
			console.log(conflicted.length === 0 ? "No path had a conflict." : "Paths that had a conflict:");
			for (const path of conflicted) console.log(`  ${path}`);
			return 0;
		}
		console.error("FAILED: the commit changes paths that had no conflict:");
		for (const path of unexpected) console.error(`  ${path}`);
		console.error(STOP_RULE);
		return 1;
	} catch (error) {
		if (!(error instanceof CheckCannotRun)) throw error;
		console.error(`The check could not run: ${error.message}`);
		console.error(`A check that did not run is not a pass. ${STOP_RULE}`);
		return 2;
	}
}

// Node gives the real path of this file, so a path through a link must be made real before the two compare.
function isEntryPoint() {
	try {
		return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
	} catch {
		return false;
	}
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
