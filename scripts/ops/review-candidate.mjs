#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const REVIEW_CANDIDATE_SCHEMA = "nexometry.review-candidate/v2";

const MANIFEST_KEYS = [
	"schema",
	"objectFormat",
	"baseRef",
	"baseSha",
	"headSha",
	"mergeTreeSha",
	"reviewPatchSha256",
	"reviewId",
];

const MAX_GIT_OUTPUT = 256 * 1024 * 1024;

function git(args, options = {}) {
	return execFileSync("git", args, {
		encoding: "utf8",
		maxBuffer: MAX_GIT_OUTPUT,
		stdio: ["ignore", "pipe", "pipe"],
		...options,
	});
}

function gitBytes(args, options = {}) {
	return execFileSync("git", args, {
		maxBuffer: MAX_GIT_OUTPUT,
		stdio: ["ignore", "pipe", "pipe"],
		...options,
	});
}

function objectFormat() {
	const format = git(["rev-parse", "--show-object-format"]).trim();
	if (format !== "sha1" && format !== "sha256") {
		throw new Error(`unsupported Git object format: ${format || "missing"}`);
	}
	return format;
}

function requireOid(value, format, label) {
	const length = format === "sha256" ? 64 : 40;
	if (!new RegExp(`^[0-9a-f]{${length}}$`).test(value ?? "")) {
		throw new Error(`${label} is not a full ${format} object ID`);
	}
	return value;
}

function resolveCommit(ref, format, label) {
	return requireOid(
		git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).trim(),
		format,
		label,
	);
}

function requireCanonicalBaseRef(ref) {
	if (typeof ref !== "string" || !/^refs\/(?:heads|remotes)\/.+/.test(ref)) {
		throw new Error("review candidate baseRef is not a canonical branch ref");
	}
	try {
		git(["check-ref-format", ref]);
		git(["show-ref", "--verify", "--hash", ref]);
	} catch {
		throw new Error("review candidate baseRef is not an existing canonical branch ref");
	}
	return ref;
}

function canonicalBaseRef(ref) {
	if (!ref || /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(ref)) {
		throw new Error("--base must be a named local or remote-tracking branch ref, not an object ID");
	}
	let canonical;
	try {
		canonical = git([
			"rev-parse",
			"--symbolic-full-name",
			"--verify",
			"--end-of-options",
			ref,
		]).trim();
	} catch {
		throw new Error("--base must resolve to an existing local or remote-tracking branch");
	}
	return requireCanonicalBaseRef(canonical);
}

function assertClean(label) {
	const status = execFileSync(
		"git",
		[
			"status",
			"--porcelain=v1",
			"-z",
			"--untracked-files=all",
			"--ignore-submodules=none",
		],
		{ maxBuffer: MAX_GIT_OUTPUT, stdio: ["ignore", "pipe", "pipe"] },
	);
	if (status.length !== 0) {
		throw new Error(`worktree is not clean ${label}`);
	}
}

function mergeTree(baseSha, headSha, format) {
	let output;
	try {
		output = git([
			`--attr-source=${baseSha}`,
			"merge-tree",
			"--write-tree",
			"--no-messages",
			baseSha,
			headSha,
		]);
	} catch (error) {
		const detail = String(error.stderr ?? "").trim();
		throw new Error(`candidate merge is not clean${detail ? `: ${detail}` : ""}`);
	}
	const lines = output.trim().split(/\r?\n/);
	if (lines.length !== 1) {
		throw new Error("git merge-tree returned unexpected output");
	}
	return requireOid(lines[0], format, "merge-tree SHA");
}

function canonicalReviewPatch(baseSha, mergeTreeSha) {
	return gitBytes([
		"-c",
		"color.ui=false",
		"-c",
		"core.quotePath=true",
		"-c",
		"diff.suppressBlankEmpty=false",
		`--attr-source=${baseSha}`,
		"diff",
		"--binary",
		"--full-index",
		"--no-renames",
		"--no-ext-diff",
		"--no-textconv",
		"--no-color",
		"--no-relative",
		"--unified=3",
		"--inter-hunk-context=0",
		"--indent-heuristic",
		"-O/dev/null",
		"--ignore-submodules=none",
		"--submodule=short",
		"--diff-algorithm=myers",
		"--src-prefix=a/",
		"--dst-prefix=b/",
		baseSha,
		mergeTreeSha,
	], {
		env: { ...process.env, GIT_DIFF_OPTS: "" },
	});
}

function sha256(value) {
	return createHash("sha256").update(value).digest("hex");
}

export function reviewIdFor(candidate) {
	const fields = [
		candidate.schema,
		candidate.objectFormat,
		candidate.baseRef,
		candidate.baseSha,
		candidate.headSha,
		candidate.mergeTreeSha,
		candidate.reviewPatchSha256,
	];
	if (fields.some((value) => typeof value !== "string")) {
		throw new Error("candidate identity fields must be strings");
	}
	return `review-v2-sha256-${sha256(JSON.stringify(fields))}`;
}

function snapshot(baseRef, format) {
	const baseObject = requireOid(
		git(["show-ref", "--verify", "--hash", baseRef]).trim(),
		format,
		"base ref object",
	);
	return {
		baseSha: resolveCommit(baseObject, format, "base SHA"),
		headSha: resolveCommit("HEAD", format, "head SHA"),
	};
}

function assertSnapshotUnchanged(expected, baseRef, format) {
	const actual = snapshot(baseRef, format);
	if (actual.baseSha !== expected.baseSha) {
		throw new Error("base ref changed while candidate identity was being evaluated");
	}
	if (actual.headSha !== expected.headSha) {
		throw new Error("HEAD changed while candidate identity was being evaluated");
	}
}

export function captureCandidate({ base }) {
	git(["rev-parse", "--is-inside-work-tree"]);
	const format = objectFormat();
	const baseRef = canonicalBaseRef(base);
	assertClean("before capture");
	const identity = snapshot(baseRef, format);
	const mergeTreeSha = mergeTree(identity.baseSha, identity.headSha, format);
	const reviewPatch = canonicalReviewPatch(identity.baseSha, mergeTreeSha);
	const candidate = {
		schema: REVIEW_CANDIDATE_SCHEMA,
		objectFormat: format,
		baseRef,
		...identity,
		mergeTreeSha,
		reviewPatchSha256: sha256(reviewPatch),
	};
	assertClean("after capture");
	assertSnapshotUnchanged(identity, baseRef, format);
	return { ...candidate, reviewId: reviewIdFor(candidate) };
}

function parseManifest(input) {
	let value;
	try {
		value = JSON.parse(readFileSync(input, "utf8"));
	} catch (error) {
		throw new Error(`cannot read review candidate manifest: ${error.message}`);
	}
	if (!value || Array.isArray(value) || typeof value !== "object") {
		throw new Error("review candidate manifest must be a JSON object");
	}
	const keys = Object.keys(value).sort();
	if (JSON.stringify(keys) !== JSON.stringify([...MANIFEST_KEYS].sort())) {
		throw new Error("review candidate manifest has missing or unknown fields");
	}
	return value;
}

function evaluateCandidate(input) {
	git(["rev-parse", "--is-inside-work-tree"]);
	const candidate = parseManifest(input);
	if (candidate.schema !== REVIEW_CANDIDATE_SCHEMA) {
		throw new Error("review candidate manifest schema is unsupported");
	}
	const format = objectFormat();
	if (candidate.objectFormat !== format) {
		throw new Error("review candidate object format does not match this repository");
	}
	requireCanonicalBaseRef(candidate.baseRef);
	for (const [label, oid] of [
		["base SHA", candidate.baseSha],
		["head SHA", candidate.headSha],
		["merge-tree SHA", candidate.mergeTreeSha],
	]) {
			requireOid(oid, format, label);
	}
	if (!/^[0-9a-f]{64}$/.test(candidate.reviewPatchSha256 ?? "")) {
		throw new Error("review patch SHA-256 is not a full lowercase digest");
	}
	const expectedReviewId = reviewIdFor(candidate);
	if (candidate.reviewId !== expectedReviewId) {
		throw new Error("review candidate manifest ID does not match its identity fields");
	}

	assertClean("before candidate evaluation");
	const identity = snapshot(candidate.baseRef, format);
	if (identity.baseSha !== candidate.baseSha) {
		throw new Error("review candidate base ref has advanced or changed");
	}
	if (identity.headSha !== candidate.headSha) {
		throw new Error("review candidate head has advanced or changed");
	}
	const actualMergeTree = mergeTree(identity.baseSha, identity.headSha, format);
	if (actualMergeTree !== candidate.mergeTreeSha) {
		throw new Error("review candidate merge tree has changed");
	}
	const reviewPatch = canonicalReviewPatch(identity.baseSha, actualMergeTree);
	if (sha256(reviewPatch) !== candidate.reviewPatchSha256) {
		throw new Error("review candidate patch digest does not match the canonical merge-result patch");
	}
	assertClean("after candidate evaluation");
	assertSnapshotUnchanged(identity, candidate.baseRef, format);
	return { candidate, reviewPatch };
}

export function materializeReviewPatch({ input }) {
	return evaluateCandidate(input).reviewPatch;
}

export function verifyCandidate({ input, patch, reviewId }) {
	const evaluated = evaluateCandidate(input);
	if (reviewId !== evaluated.candidate.reviewId) {
		throw new Error("reviewer returned a different review ID");
	}
	let suppliedPatch;
	try {
		suppliedPatch = readFileSync(patch);
	} catch (error) {
		throw new Error(`cannot read review candidate patch: ${error.message}`);
	}
	if (!suppliedPatch.equals(evaluated.reviewPatch)) {
		throw new Error("supplied review patch is not the canonical merge-result patch");
	}
	return evaluated.candidate;
}

function usage() {
	return [
		"Usage:",
		"  review-candidate.mjs capture --base <named-ref>",
		"  review-candidate.mjs patch --input <manifest.json>",
		"  review-candidate.mjs verify --input <manifest.json> --patch <patch> --review-id <id>",
	].join("\n");
}

function parseArgs(argv) {
	const [command, ...rest] = argv;
	const options = {};
	for (let index = 0; index < rest.length; index += 2) {
		const key = rest[index];
		const value = rest[index + 1];
		if (!key?.startsWith("--") || value === undefined || value.startsWith("--")) {
			throw new Error(usage());
		}
		const name = key.slice(2);
		if (Object.hasOwn(options, name)) throw new Error(`duplicate option: ${key}`);
		options[name] = value;
	}
	return { command, options };
}

export function main(argv = process.argv.slice(2)) {
	const { command, options } = parseArgs(argv);
	if (command === "capture") {
		if (Object.keys(options).sort().join(",") !== "base") throw new Error(usage());
		process.stdout.write(`${JSON.stringify(captureCandidate(options), null, 2)}\n`);
		return;
	}
	if (command === "patch") {
		if (Object.keys(options).sort().join(",") !== "input") throw new Error(usage());
		process.stdout.write(materializeReviewPatch({ input: options.input }));
		return;
	}
	if (command === "verify") {
		if (Object.keys(options).sort().join(",") !== "input,patch,review-id") {
			throw new Error(usage());
		}
		const candidate = verifyCandidate({
			input: options.input,
			patch: options.patch,
			reviewId: options["review-id"],
		});
		process.stdout.write(`verified ${candidate.reviewId}\n`);
		return;
	}
	throw new Error(usage());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		main();
	} catch (error) {
		process.stderr.write(`review-candidate: ${error.message}\n`);
		process.exitCode = 1;
	}
}
