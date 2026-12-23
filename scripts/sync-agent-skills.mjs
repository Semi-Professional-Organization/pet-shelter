#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	copyFileSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	rmSync,
	statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CANONICAL, MIRRORS, PER_RUNTIME } from "./skills-config.mjs";

// Directory ownership prevents runtime references from leaking into another tree.
const isPerRuntime = (rel) => PER_RUNTIME.has(rel.split("/")[0]);

const mirroredOnly = (rels) => rels.filter((rel) => !isPerRuntime(rel));

const requiredSharedPaths = (rels) => {
	const mirrored = mirroredOnly(rels);
	return mirrored.length ? mirrored : null;
};

// Runtime-owned files resemble stale mirror files but must never be deleted.
const staleInMirror = (mirrorRels, wanted) =>
	mirrorRels.filter((rel) => !wanted.has(rel) && !isPerRuntime(rel)).sort();

const CR = 0x0d;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const git = (args) =>
	execFileSync("git", args, {
		maxBuffer: 1 << 28,
		stdio: ["ignore", "pipe", "pipe"],
	});

const zsplit = (buf) => buf.toString("utf8").split("\0").filter(Boolean);

// ------------------------------------------------------------------ pure core

/**
 * Set comparison in BOTH directions. A subset match is not parity: a mirror that holds every
 * canonical file plus one stale extra is diverged, and a one-directional loop cannot see it.
 * @param {Map<string, string>} canonical
 * @param {Map<string, string>} mirror
 * @returns {{missing: string[], extra: string[], changed: string[]}}
 * O(n) time, O(n) space in the number of files.
 */
function compare(canonical, mirror) {
	const missing = [];
	const changed = [];
	const extra = [];
	for (const [rel, hash] of canonical) {
		if (!mirror.has(rel)) missing.push(rel);
		else if (mirror.get(rel) !== hash) changed.push(rel);
	}
	for (const rel of mirror.keys()) if (!canonical.has(rel)) extra.push(rel);
	return {
		missing: missing.sort(),
		extra: extra.sort(),
		changed: changed.sort(),
	};
}

const isDiverged = (d) =>
	d.missing.length + d.extra.length + d.changed.length > 0;

// ------------------------------------------------------------------- io shell

function pathsUnder(root, { includeUntracked }) {
	const args = ["ls-files", "-z", "--cached"];
	if (includeUntracked) args.push("--others", "--exclude-standard");
	args.push("--", root);
	// --cached can list the same path twice when it is staged and modified; dedupe.
	return [
		...new Set(zsplit(git(args)).map((p) => p.slice(root.length + 1))),
	].sort();
}

// Binary files can contain CR bytes without violating line-ending policy.
function binaryPaths(root, rels) {
	if (rels.length === 0) return new Set();
	const input = rels.map((rel) => `${root}/${rel}`).join("\0");
	// -z output is NUL-separated triples: path, attribute, value.
	const fields = zsplit(
		execFileSync("git", ["check-attr", "--stdin", "-z", "binary"], {
			input,
			maxBuffer: 1 << 28,
			stdio: ["pipe", "pipe", "pipe"],
		}),
	);
	const binary = new Set();
	for (let i = 0; i + 2 < fields.length; i += 3) {
		if (fields[i + 2] === "set") binary.add(fields[i].slice(root.length + 1));
	}
	return binary;
}

const abs = (root, rel) => join(root, ...rel.split("/"));

function digestTree(root, rels) {
	const binary = binaryPaths(root, rels);
	const hashes = new Map();
	const cr = [];
	const absent = [];
	for (const rel of rels) {
		let bytes;
		try {
			bytes = readFileSync(abs(root, rel));
		} catch (error) {
			// Missing paths belong in the divergence report instead of aborting the gate.
			if (error.code === "ENOENT" || error.code === "EISDIR") {
				absent.push(rel);
				continue;
			}
			throw error;
		}
		if (!binary.has(rel) && bytes.includes(CR)) cr.push(rel);
		hashes.set(rel, sha256(bytes));
	}
	return { hashes, cr, absent };
}

function reportCr(root, cr) {
	console.error(
		`${cr.length} text file(s) under ${root} contain CR. ` +
			`.gitattributes pins '* text=auto eol=lf'; this gate cannot be trusted until they are fixed.`,
	);
	for (const rel of cr) console.error(`    ${root}/${rel}`);
}

function reportUnreadable(root, missing) {
	console.error(
		`${missing.length} file(s) under ${root} are listed by git but absent from the worktree ` +
			`(sparse checkout, interrupted rebase, or an uncommitted delete):`,
	);
	for (const rel of missing) console.error(`    ${root}/${rel}`);
}

function reportDiff(mirror, d) {
	console.error(`\n${mirror} has diverged from ${CANONICAL}:`);
	for (const rel of d.missing) console.error(`  missing  ${rel}`);
	for (const rel of d.extra) console.error(`  extra    ${rel}`);
	for (const rel of d.changed) console.error(`  differs  ${rel}`);
}

function canonicalPaths(purpose) {
	const rels = pathsUnder(CANONICAL, { includeUntracked: true });
	const mirrored = requiredSharedPaths(rels);
	if (!mirrored) {
		console.error(
			`${CANONICAL} holds no shared files. Refusing to ${purpose}.`,
		);
		return null;
	}
	return {
		mirrored,
		perRuntime: rels.filter(isPerRuntime),
	};
}

// The exemption must fail closed if a runtime loses its loadable body.
function hasBody(text) {
	return text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "").trim().length > 0;
}

function perRuntimeIntegrity() {
	const problems = [];
	const requiredBodies = new Set(
		[...PER_RUNTIME].map((dir) => `${dir}/SKILL.md`),
	);

	for (const root of [CANONICAL, ...MIRRORS]) {
		for (const rel of requiredBodies) {
			const path = abs(root, rel);
			let stat;
			try {
				// A symlink is not a loadable body, so do not follow it.
				stat = lstatSync(path);
			} catch {
				problems.push(
					`${root}/${rel} is missing. Each runtime owns its own copy of this file, so it ` +
						`cannot be regenerated by \`node scripts/sync-agent-skills.mjs --write\`: write it by hand.`,
				);
				continue;
			}
			if (!stat.isFile()) {
				problems.push(
					`${root}/${rel} is not a regular file. A directory or symlink here reads as ` +
						`"present" while no runtime can load a body from it.`,
				);
				continue;
			}
			const body = readFileSync(path, "utf8");
			if (!hasBody(body)) problems.push(`${root}/${rel} has no skill body.`);
			if (body.includes("\r")) {
				problems.push(
					`${root}/${rel} contains CR. .gitattributes pins '* text=auto eol=lf'; a runtime ` +
						`parsing YAML frontmatter can see the difference.`,
				);
			}
		}

		const references = pathsUnder(root, { includeUntracked: true }).filter(
			(rel) => isPerRuntime(rel) && !requiredBodies.has(rel),
		);
		// Runtime-owned untracked files must satisfy the same integrity checks before commit.
		const binary = binaryPaths(root, references);
		for (const rel of references) {
			if (binary.has(rel)) continue;
			try {
				if (readFileSync(abs(root, rel)).includes(CR)) {
					problems.push(`${root}/${rel} contains CR.`);
				}
			} catch {
				problems.push(
					`${root}/${rel} is listed by git but absent from the worktree.`,
				);
			}
		}
	}

	return problems;
}

function check() {
	const paths = canonicalPaths("report parity over nothing");
	if (!paths) return 1;
	const rels = paths.mirrored;

	const canonical = digestTree(CANONICAL, rels);
	let failed = false;
	for (const [report, list] of [
		[reportCr, canonical.cr],
		[reportUnreadable, canonical.absent],
	]) {
		if (list.length) {
			report(CANONICAL, list);
			failed = true;
		}
	}

	const ownedProblems = perRuntimeIntegrity();
	if (ownedProblems.length) {
		console.error(
			`\n${ownedProblems.length} per-runtime skill file problem(s):`,
		);
		for (const p of ownedProblems) console.error(`  ${p}`);
		failed = true;
	}

	const wanted = new Set(rels);
	for (const mirror of MIRRORS) {
		// Hash the mirror at CANONICAL's paths, read straight off disk. Enumerating the mirror's own
		// tracked list instead would call a freshly written but not-yet-committed mirror file
		// "missing", which is what `node scripts/sync-agent-skills.mjs --write` produces for every new skill.
		const m = digestTree(mirror, rels);
		if (m.cr.length) {
			reportCr(mirror, m.cr);
			failed = true;
		}
		// `extra` is asked of the TRACKED list only: a committed file canonical no longer has is
		// stale and must go, while an untracked one is somebody's personal skill and is not ours.
		const d = compare(canonical.hashes, m.hashes);
		d.extra = staleInMirror(
			pathsUnder(mirror, { includeUntracked: false }),
			wanted,
		);
		if (isDiverged(d)) {
			reportDiff(mirror, d);
			failed = true;
		}
	}

	if (failed) {
		console.error(
			"\nRun `node scripts/sync-agent-skills.mjs --write` to regenerate the mirrors, then commit them.",
		);
		return 1;
	}
	console.log(
		`Agent skills in sync: ${rels.length} file(s) byte-identical across ` +
			`${[CANONICAL, ...MIRRORS].join(", ")}` +
			`${paths.perRuntime.length ? `, plus ${PER_RUNTIME.size} per-runtime skill director${PER_RUNTIME.size === 1 ? "y" : "ies"} owned separately (${paths.perRuntime.length} canonical file(s) exempt from mirroring)` : ""}.`,
	);
	return 0;
}

function write() {
	const paths = canonicalPaths("blank the mirrors");
	if (!paths) return 1;
	const rels = paths.mirrored;
	const wanted = new Set(rels);

	for (const mirror of MIRRORS) {
		// Runtime-owned files match the stale shape but cannot be regenerated.
		let removed = 0;
		for (const rel of staleInMirror(
			pathsUnder(mirror, { includeUntracked: false }),
			wanted,
		)) {
			rmSync(abs(mirror, rel), { force: true });
			removed++;
		}
		for (const rel of rels) {
			const dest = abs(mirror, rel);
			mkdirSync(dirname(dest), { recursive: true });
			// A directory sitting where a file must go would make copyFileSync throw EISDIR mid-run,
			// leaving the mirror half-written. Clear it first.
			try {
				if (statSync(dest).isDirectory())
					rmSync(dest, { recursive: true, force: true });
			} catch {
				// Nothing there yet, which is the normal case.
			}
			copyFileSync(abs(CANONICAL, rel), dest);
		}
		console.log(
			`${mirror} <- ${rels.length} file(s)${removed ? `, ${removed} stale removed` : ""}`,
		);
	}

	console.log(`\nStage them: git add ${[CANONICAL, ...MIRRORS].join(" ")}\n`);
	// Prove the write achieved what it claims rather than trusting that every copy landed.
	return check();
}

function selfTest() {
	const failures = [];
	let cases = 0;
	const eq = (label, got, want) => {
		cases += 1;
		if (JSON.stringify(got) !== JSON.stringify(want)) {
			failures.push(
				`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
			);
		}
	};
	eq("empty body", hasBody("   "), false);
	eq("frontmatter alone", hasBody("---\nname: midwife\n---\n"), false);
	eq("body", hasBody("---\nname: midwife\n---\nInstructions"), true);
	const m = (pairs) => new Map(pairs);
	const hashOf = (...buffers) => m(buffers.map((b, i) => [`f${i}`, sha256(b)]));

	eq("identical", compare(m([["a", "1"]]), m([["a", "1"]])), {
		missing: [],
		extra: [],
		changed: [],
	});
	eq(
		"missing",
		compare(
			m([
				["a", "1"],
				["b", "2"],
			]),
			m([["a", "1"]]),
		),
		{ missing: ["b"], extra: [], changed: [] },
	);
	eq(
		"extra",
		compare(
			m([["a", "1"]]),
			m([
				["a", "1"],
				["z", "9"],
			]),
		),
		{ missing: [], extra: ["z"], changed: [] },
	);
	eq("changed", compare(m([["a", "1"]]), m([["a", "2"]])), {
		missing: [],
		extra: [],
		changed: ["a"],
	});
	// An empty canonical must never read as parity, even before check()'s own guard.
	eq("empty canonical", isDiverged(compare(m([]), m([["a", "1"]]))), true);
	// A trailing-newline difference is a real difference. This is the case a human eye loses, and
	// it is the one that was live between .claude/skills/ and .github/skills/ when this was written.
	eq(
		"trailing newline",
		isDiverged(compare(hashOf(Buffer.from("x\n")), hashOf(Buffer.from("x")))),
		true,
	);
	// A BOM is a real difference, and a committed BOM loss is the one check:encoding cannot see.
	// Spelled as an escape, not a literal: this file must stay ASCII-clean so that a codepage
	// round-trip cannot quietly degrade the case into a vacuous pass. (check-encoding-drift.mjs
	// pins the same rule on itself.)
	eq(
		"bom",
		isDiverged(
			compare(
				hashOf(Buffer.from("x\n")),
				hashOf(Buffer.from("\uFEFFx\n", "utf8")),
			),
		),
		true,
	);
	// CR detection is byte-exact, and must survive being embedded mid-file rather than at the end.
	eq("cr detected", Buffer.from("a\r\nb\n").includes(CR), true);
	eq("lf only", Buffer.from("a\nb\n").includes(CR), false);

	const dir = [...PER_RUNTIME][0];
	const owned = `${dir}/SKILL.md`;
	const ownedRef = `${dir}/references/codex.md`;
	eq("owned body is not mirrored", mirroredOnly([owned, "a/SKILL.md"]), [
		"a/SKILL.md",
	]);
	eq("owned references are not mirrored", mirroredOnly([ownedRef]), []);
	eq(
		"runtime-only canonical cannot pass",
		requiredSharedPaths([owned, ownedRef]),
		null,
	);
	eq("shared canonical can pass", requiredSharedPaths([owned, "a/SKILL.md"]), [
		"a/SKILL.md",
	]);
	eq("ordinary paths still mirror", mirroredOnly(["a/SKILL.md"]), [
		"a/SKILL.md",
	]);
	eq("sibling skill still mirrors", mirroredOnly([`${dir}-notes/SKILL.md`]), [
		`${dir}-notes/SKILL.md`,
	]);
	eq("owned body is never stale", staleInMirror([owned], new Set()), []);
	eq(
		"owned reference is never stale",
		staleInMirror([ownedRef], new Set()),
		[],
	);
	eq("orphan is still stale", staleInMirror(["gone/SKILL.md"], new Set()), [
		"gone/SKILL.md",
	]);
	eq(
		"wanted path is not stale",
		staleInMirror(["a/SKILL.md"], new Set(["a/SKILL.md"])),
		[],
	);
	eq(
		"exemption entries are bare directory names",
		[...PER_RUNTIME].filter((d) => d.includes("/") || d.startsWith(".")),
		[],
	);
	eq("exemption is non-empty", PER_RUNTIME.size > 0, true);

	// The script itself must stay ASCII-clean so UTF-8 escapes do not degrade.
	const selfBytes = readFileSync(fileURLToPath(import.meta.url));
	const nonAscii = [];
	for (let i = 0; i < selfBytes.length; i++) {
		if (selfBytes[i] > 127) nonAscii.push(selfBytes[i]);
	}
	eq("self is ascii-clean", nonAscii.length, 0);

	if (failures.length) {
		console.error("sync-agent-skills --self-test FAILED:");
		for (const f of failures) console.error(`  - ${f}`);
		return 1;
	}
	console.log(`sync-agent-skills --self-test passed (${cases} cases)`);
	return 0;
}

// Git pathspecs must resolve from the repository root.
process.chdir(git(["rev-parse", "--show-toplevel"]).toString().trim());

const KNOWN = new Set(["--check", "--write", "--self-test"]);
const args = process.argv.slice(2);
const unknown = args.filter((a) => !KNOWN.has(a));
if (unknown.length) {
	// Rejecting unknown flags prevents a misspelled write from reporting success.
	console.error(`Unknown argument(s): ${unknown.join(" ")}`);
	console.error(
		`Usage: node scripts/sync-agent-skills.mjs [${[...KNOWN].join(" | ")}]`,
	);
	process.exitCode = 2;
} else {
	// process.exit() can truncate piped output on POSIX.
	process.exitCode = args.includes("--self-test")
		? selfTest()
		: args.includes("--write")
			? write()
			: check();
}
