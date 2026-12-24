import { reviewRecord } from "../../ops/review-record.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { codeChangedSince, kindOf, measure, numstat } from "./pr-facts.mjs";

import { readFileSync } from "node:fs";
import { checkMerge } from "../../ops/merge-check.mjs";
import { parseRoster, parseAgentIds } from "../../ops/agents-list.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { check, post, run, waive, selectStatus } from "../../ops/review-status.mjs";

test("a late older pass cannot hide a higher pass on the same PR", () => {
	const older = { description: "PR #7, pass 2, read abc, no open blockers", state: "success" };
	const higher = { description: "PR #7, pass 3, read abc, 1 open", state: "failure" };
	const repost = { description: "PR #7, pass 3, read abc, no open blockers", state: "success" };
	const other = { description: "PR #8, pass 4, read abc, 1 open", state: "failure" };
	const waiver = { description: "PR #7, waived by owner: unavailable", state: "success" };
	assert.equal(selectStatus([other, older, higher], 7), higher);
	assert.equal(selectStatus([repost, higher], 7), repost);
	assert.equal(selectStatus([waiver, higher], 7), higher);
	assert.equal(selectStatus([older, waiver, higher], 7), higher);
	assert.equal(selectStatus([other], 7), null);
});

test("the specialist tables parse identically after Windows checkout", () => {
	const lf = readFileSync(new URL("../../../docs/bench.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
	for (const parse of [parseRoster, parseAgentIds])
		assert.deepEqual(parse(lf.replaceAll("\n", "\r\n")), parse(lf));
});
function repository(t) {
	assert.ok(!process.env.GIT_DIR && !process.env.GIT_INDEX_FILE && !process.env.GIT_WORK_TREE, "use an isolated Git environment");
	const cwd = mkdtempSync(join(tmpdir(), "review-git-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
	git("init", "-q", "-b", "main");
	git("config", "user.name", "Git regression test");
	git("config", "user.email", "test@example.invalid");
	git("config", "core.autocrlf", "false");
	function commit(files) {
		for (const [path, text] of Object.entries(files)) {
			mkdirSync(dirname(join(cwd, path)), { recursive: true });
			writeFileSync(join(cwd, path), text);
			git("add", "--", path);
		}
		const sha = git("commit-tree", git("write-tree"), ...(
			git("rev-list", "--all", "--count") === "0" ? [] : ["-p", "HEAD"]
		));
		git("update-ref", "HEAD", sha);
		return sha;
	}
	return { cwd, git, commit };
}

test("a base rename cannot turn an unreviewed document into reviewed code", t => {
	const { cwd, git, commit } = repository(t);
	const original = commit({ "docs/guide.md": "base\n" });
	git("switch", "-q", "-c", "topic");
	const reviewed = commit({ "docs/guide.md": "edit\n", "check.js": "1\n" });
	git("switch", "-q", "main");
	git("mv", "docs/guide.md", "AGENTS.md");
	const base = commit({});
	const head = commit({ "AGENTS.md": "edit\n", "check.js": "1\n" });
	assert.deepEqual(codeChangedSince(cwd, base, reviewed, head, original).changed, ["AGENTS.md"]);
	assert.deepEqual(codeChangedSince(cwd, base, reviewed, reviewed, original).changed, []);
	assert.equal(git("merge-base", base, reviewed), original);
});

test("PR attributes cannot silence a base merge conflict", t => {
	const { cwd, git, commit } = repository(t);
	commit({ "file.txt": "base\n" });
	git("branch", "topic");
	commit({ "file.txt": "main\n" });
	git("switch", "-q", "topic");
	commit({ "file.txt": "topic\n", ".gitattributes": "file.txt merge=union\n" });
	const cli = fileURLToPath(new URL("../../ops/review-candidate.mjs", import.meta.url));
	const run = spawnSync(process.execPath, [cli, "capture", "--base", "main"], { cwd, encoding: "utf8" });
	assert.match(run.stderr, /candidate merge is not clean/);
});

test("a base rewind cannot grant review to previously upstream code", t => {
	const { cwd, commit } = repository(t);
	const rewound = commit({ "README.md": "initial\n" });
	const reviewedFork = commit({ "policy.js": "1\n" });
	const reviewed = commit({ "check.js": "2\n" });
	const head = commit({ "README.md": "updated\n" });
	assert.deepEqual(codeChangedSince(cwd, rewound, reviewed, head, reviewedFork).changed, ["policy.js"]);
	assert.deepEqual(codeChangedSince(cwd, reviewedFork, reviewed, head, reviewedFork).changed, []);
});

test("same-head approval expires when the base rewinds", t => {
	const { cwd, commit } = repository(t);
	const initial = commit({ "README.md": "start" });
	const fork = commit({ "policy.js": "1" });
	const docs = commit({ "docs/guide.md": "guide" });
	const head = commit({ "check.js": "2" });
	// Test double for GitHub commit statuses.
	const pull = { head, base: fork };
	const statuses = [];
	const api = { pull: () => pull, statuses: () => statuses, post: (_, status) => statuses.unshift(status) };
	const options = { repository: cwd, api };
	assert.equal(check(7, { ...options, base: head }).exitCode, 1);
	assert.equal(check(7, { ...options, head: fork }).exitCode, 1);
	assert.throws(() => waive(7, { reason: "offline", open: 1 }, options), /blockers/);
	assert.throws(() => waive(7, { reason: "offline" }, options), /blockers/);
	const report = { read: head, pass: 1, open: 0, fork };
	// Advancing main can remove policy.js from the diff without adding unread code.
	post(7, { ...report, fork: initial }, options);
	assert.equal(check(7, options).exitCode, 0);
	post(7, report, options);
	assert.equal(check(7, options).exitCode, 0);
	pull.base = docs;
	post(7, report, options);
	assert.equal(check(7, options).exitCode, 0);
	post(7, { ...report, open: 1 }, options);
	assert.equal(check(7, options).exitCode, 1);
	assert.throws(() => waive(7, { reason: "offline", open: 0 }, options), /blockers/);
	post(7, report, options);
	assert.equal(check(7, options).exitCode, 0);
	pull.base = initial;
	assert.equal(check(7, options).exitCode, 1);
	assert.throws(() => post(7, report, options), /merge base/);
});

test("assets do not count toward code size", () => {
	for (const dir of ["scripts", "tests", ".agents"])
		assert.equal(kindOf(dir + "/logo.svg"), "asset");
});

test("a long text replacement never reads the old gitlink as a blob", t => {
	const { cwd, git, commit } = repository(t);
	git("update-index", "--add", "--cacheinfo", "160000," + "1".repeat(40) + ",vendor");
	const base = commit({});
	git("update-index", "--force-remove", "vendor");
	const head = commit({ vendor: "a".repeat(1100) });
	assert.ok(numstat(cwd, base, head).files[0].added > 1);
});

test("waivers expire with the merge base and cannot hide a higher pass", t => {
	const { cwd, commit } = repository(t);
	const initial = commit({ "README.md": "start" });
	const fork = commit({ "policy.js": "1" });
	const head = commit({ "check.js": "2" });
	// Test double for GitHub commit statuses.
	const pull = { head, base: fork };
	const statuses = [];
	const api = { pull: () => pull, statuses: () => statuses, post: (_, status) => statuses.unshift(status) };
	const options = { repository: cwd, api };
	waive(7, { reason: "offline", open: 0 }, options);
	assert.equal(check(7, options).exitCode, 0);
	pull.base = initial;
	assert.equal(check(7, options).exitCode, 1);
	pull.base = fork;
	post(7, { read: head, pass: 3, open: 0, fork }, options);
	waive(7, { reason: "offline", open: 0 }, options);
	assert.match(statuses[0].description, /pass 3/);
	pull.base = initial;
	waive(7, { reason: "offline", open: 0 }, options);
	pull.base = fork;
	assert.equal(check(7, options).exitCode, 0);
	assert.throws(() => post(7, { read: head, pass: 2, open: 1, fork }, options), /older pass/);
});

test("moving source into docs counts removed code without inflating additions", t => {
	const { cwd, git, commit } = repository(t);
	const base = commit({ "src/tracker.js": "run();\n" });
	git("mv", "src/tracker.js", "tracker.md");
	const head = commit({});
	const result = measure(numstat(cwd, base, head).files);
	assert.equal(result.deletedByKind.product, 1);
	assert.equal(result.addedByKind.product ?? 0, 0);
});

test("Git binary numstat still counts UTF-16 deletions across code kinds", t => {
	const { cwd, git, commit } = repository(t);
	const text = Buffer.from("\ufeffecho one\necho two\n", "utf16le");
	const base = commit({ "gone.js": "a();\rb();\rc();\r", "old.ps1": text, "scripts/keep.ps1": text });
	git("rm", "-q", "old.ps1", "gone.js");
	const head = commit({ "scripts/keep.ps1": Buffer.from("\ufeffecho one\n", "utf16le") });
	const result = measure(numstat(cwd, base, head).files);
	assert.equal(result.deletedByKind.product, 5);
	assert.equal(result.deletedByKind.tooling, 1);
});

test("a UTF-16 command reorder counts as a code change", t => {
	const { cwd, commit } = repository(t);
	const base = commit({ "run.ps1": Buffer.from("cd first\ncd second\n", "utf16le") });
	const head = commit({ "run.ps1": Buffer.from("cd second\ncd first\n", "utf16le") });
	const result = measure(numstat(cwd, base, head).files);
	assert.equal(result.addedByKind.product, 1);
	assert.equal(result.deletedByKind.product, 1);
});

test("later main attributes cannot erase a conflict at the rebase point", t => {
	const { cwd, git, commit } = repository(t);
	const fork = commit({ "file.js": "base\n" });
	git("switch", "-q", "-c", "topic");
	const reviewed = commit({ "file.js": "topic\n" });
	git("switch", "-q", "main");
	const rebasePoint = commit({ "file.js": "main\n" });
	const base = commit({ ".gitattributes": "file.js merge=union\n" });
	git("switch", "-q", "-c", "rebased", rebasePoint);
	const head = commit({ "file.js": "topic\nmain\n" });
	assert.deepEqual(codeChangedSince(cwd, base, reviewed, head, fork).conflicted, ["file.js"]);
});

test("CR-only lines count in every code category", t => {
	const { cwd, commit } = repository(t);
	const base = commit({ "README.md": "initial" });
	const text = "run()\r".repeat(401);
	const head = commit({ "src/a.js": text, "scripts/a.js": text, "tests/a.js": text, ".agents/a.md": text });
	const { addedByKind } = measure(numstat(cwd, base, head).files);
	for (const kind of ["product", "tooling", "test", "harness"]) assert.equal(addedByKind[kind], 401);
});

test("waiver fetches missing commits from the named target remote", t => {
	const upstream = repository(t);
	const base = upstream.commit({ "README.md": "initial" });
	const head = upstream.commit({ "check.js": "1" });
	const local = repository(t);
	local.git("remote", "add", "upstream", upstream.cwd);
	// Test double for GitHub. All Git operations use isolated local repositories.
	const statuses = [];
	const api = { pull: () => ({ head, base }), statuses: () => statuses, post: (_, status) => statuses.unshift(status) };
	const result = run(["waive", "7", "--reason", "offline", "--open", "0", "--fetch-from", "upstream"], { api, repository: local.cwd });
	assert.equal(result.exitCode, 0);
	assert.equal(statuses.length, 1);
});

test("a docs-only head cannot hide an explicit failed pass", t => {
	const { cwd, commit } = repository(t);
	const base = commit({ "README.md": "initial" });
	const head = commit({ "README.md": "updated" });
	// Test double for a carried blocker.
	const api = { pull: () => ({ base, head }), statuses: () => [
		{ state: "failure", description: "PR #7, pass 2, read abc, 1 open" },
	] };
	assert.equal(check(7, { api, repository: cwd }).exitCode, 1);
	api.statuses = () => [];
	assert.equal(check(7, { api, repository: cwd }).exitCode, 1);
	assert.equal(check(7, { api, repository: cwd, open: 1 }).exitCode, 1);
	assert.equal(check(7, { api, repository: cwd, open: 0 }).exitCode, 0);
});

test("resolving a file-directory conflict only excuses displaced descendants", t => {
	const { cwd, git, commit } = repository(t);
	const ancestor = commit({ "README.md": "base" });
	git("branch", "topic");
	const first = commit({ settings: "file" });
	git("switch", "-q", "topic");
	const second = commit({ "settings/defaults.json": "{}" });
	const merge = tree => git("commit-tree", tree, "-p", first, "-p", second);
	assert.deepEqual(checkMerge(merge(ancestor + "^{tree}"), cwd).unexpected, []);
	assert.deepEqual(checkMerge(merge(first + "^{tree}"), cwd).unexpected, []);
	const unrelated = commit({ "settings/other": "unrelated" });
	assert.deepEqual(checkMerge(merge(unrelated + "^{tree}"), cwd).unexpected, ["settings/other"]);
});

test("review records count the original ratings and test lines, and require a continuation reason", t => {
	const { cwd, commit } = repository(t);
	const mergeBase = commit({ "docs/guide.md": "base\n" });
	const head = commit({ "tests/unit/check.test.ts": "x\n".repeat(101) });
	const report = { commit: head, mergeBase, findings: [{ severity: "Low" }] };
	const record = (extra = {}) => reviewRecord(cwd, { report, pass: 1, open: 0, ...extra });
	const first = record();
	assert.equal(first.size, "M");
	assert.equal(first.added, 101);
	assert.equal(first.action, "stop");
	assert.deepEqual(first.counts, { Critical: 0, High: 0, Medium: 0, Low: 1 });
	assert.equal(first.introduced, "not measured");
	assert.ok(Date.parse(first.recordedAt));
	assert.throws(() => record({ pass: 2 }), /reason/);
	assert.throws(() => record({ pass: 2, reason: "Low fixes" }), /reason/);
	assert.throws(() => record({ pass: 2, reason: "blocker fix", previousOpen: 0, detail: "L1" }), /blocker/);
	const next = record({ pass: 2, previousOpen: 0, reason: "independent change", detail: "new feature", introduced: "L1 Low" });
	assert.equal(next.introduced, "L1 Low");
	assert.equal(next.read, head);
	assert.equal(next.mergeBase, mergeBase);
	assert.throws(() => record({ report: { ...report, findings: [{ severity: "unknown" }] } }), /severity/);
	assert.throws(() => record({ open: -1 }), /open/);
});
