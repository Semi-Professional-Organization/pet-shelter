/**
 * What the repository knows about the diff of a pull request, with no body reading and no GitHub
 * calls: which files count as code, how a diff is measured, the size, type and tier labels, and
 * the comparison that tells whether code changed since a reviewed commit (point 5 of
 * `.github/the-code-review-pass.md`). CI tests the module from its checkout.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SIZE_SMALL_MAX = 100;
export const SIZE_WARN_OVER = 400;
// The kinds whose added lines `codeLinesAdded` counts.
const CODE_KINDS = ["product", "test", "tooling", "harness"];
const LINE_KINDS = new Set([...CODE_KINDS, "docs", "fixture", "config", "asset", "generated"]);
export const PR_SIZE_LABELS = ["size:S", "size:M", "size:L"];
export const PR_TYPE_LABELS = [
	"type:bug",
	"type:feature",
	"type:qol",
	"type:maintenance",
	"type:task",
	"type:investigation",
];
export const PR_MODEL_LABELS = ["tier:T4", "tier:T3", "tier:T2", "tier:T1"];
// Replace legacy model labels when planning the single tier label.
const isTierFamily = (label) =>
	label.startsWith("tier:") || label.startsWith("model:");
export const ISSUE_TYPE_TO_PR_TYPE = new Map([
	["Bug", "type:bug"],
	["Feature", "type:feature"],
	["Quality of life", "type:qol"],
	["Quality of Life", "type:qol"],
	["Maintenance", "type:maintenance"],
	["Task", "type:task"],
	["Investigation", "type:investigation"],
]);
export function validateIssueFields(issue) {
	if (!issue || typeof issue !== "object" || Array.isArray(issue)
		|| (issue.tracker !== undefined && typeof issue.tracker !== "boolean")
		|| (issue.type != null && !ISSUE_TYPE_TO_PR_TYPE.has(issue.type))
		|| (issue.priority != null && !["Urgent", "High", "Medium", "Low"].includes(issue.priority))
		|| (issue.effort != null && !["S", "M", "L"].includes(issue.effort)))
		throw new Error("Invalid issue or linked issue type, priority, effort or tracker flag");
}

const MAINTENANCE_PREFIXES = new Set([
	"refactor",
	"chore",
	"test",
	"perf",
	"ci",
	"build",
	"docs",
	"style",
	"revert",
]);
export const UPDATE_BOTS = new Set(["dependabot[bot]", "renovate[bot]"]);

// ---------------------------------------------------------------------------------------------
// The classifier. One place, with a table of tests in pr-facts.test.mjs. It is not
// scripts/ci/changed-suites.mjs, which sorts files for test selection and answers another
// question.

/** AGENTS.md: "Files under docs/ and other *.md files do not count, but AGENTS.md, CLAUDE.md and
 * every file under .claude/, .agents/, .codex/ and .github/ count." AGENTS.md and CLAUDE.md
 * count in any folder: each is an instruction file for an agent. A prose file with another
 * name or outside docs/ (a README.txt) counts as code: the owner kept the words of AGENTS.md. */
export function countsAsCode(file) {
	if (/^\.(claude|agents|codex|github)\//.test(file)) return true;
	if (/^(AGENTS|CLAUDE)\.md$/.test(path.posix.basename(file))) return true;
	return !(file.startsWith("docs/") || /\.md$/i.test(file));
}

const HARNESS_PATHS = [
	/^\.(claude|agents|codex)\//,
	/^\.github\/(agents|skills|instructions|prompts)\//,
	/^\.github\/(copilot-instructions|\.agent)\.md$/,
	/^scripts\/(claude|evals)\//,
	/^skills-lock\.json$/,
	/^\.hallmark\//,
];
const GENERATED_PATHS = [
	/(^|\/)(yarn\.lock|package-lock\.json|pnpm-lock\.yaml|packages\.lock\.json)$/,
	/\.lock$/,
	/^contracts\/openapi\.json$/,
	/(^|\/)openapi\.d\.ts$/,
	/(^|\/)migrations\/meta\//,
	/\.Designer\.cs$/,
	/\.generated\.[^/]+$/,
	// The ratchet baselines that their tools write (`--update`), such as coverage-ratchet.json.
	/(^|\/)[\w.-]*ratchet\.json$/,
	// scripts/db2dbml.ts writes it from the schema.
	/^packages\/db\/database\.dbml$/,
];
// Images, fonts, media, archives, libraries, models and databases: their lines mean nothing. A
// path that the base marks binary (`-diff`) is an asset too (numstat reads the mark).
const ASSET_NAME =
	/\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|svgz?|woff2?|ttf|otf|eot|mp3|mp4|webm|wav|ogg|pdf|zip|gz|7z|tar|xz|br|rar|jar|wasm|dll|exe|so|dylib|pdb|onnx|db|sqlite3?)$/i;
const TEST_SEGMENT =
	/^(tests?|__tests__|__mocks__|e2e|testing|TestHelpers|\.storybook|[\w.]+\.Tests?)$/;
const TEST_NAME =
	/(\.(spec|test|stories)\.[^.]+|^test_[^/]*\.py|_test\.py|^(vitest|playwright)[\w.-]*\.[cm]?[jt]s|^test-setup[\w.-]*\.ts|\.runsettings|^tsconfig\.spec\.json)$/;
const FIXTURE_SEGMENT = /^(fixtures?|__fixtures__)$/;
const CONFIG_SEGMENT = /^\.(vscode|idea)$/;
const CONFIG_NAME =
	/^\.(gitignore|gitattributes|editorconfig|prettierrc[\w.]*|prettierignore|postcssrc[\w.]*|dockerignore|nvmrc)$/;

/**
 * PR size counts product, test, tooling and harness lines. A SQL migration is product: it
 * holds reviewed security code. The order of the tests decides a path that fits two kinds. A file
 * that the base marks `linguist-generated` or `linguist-vendored` is generated too (numstat reads the mark).
 */
export function kindOf(file) {
	const segments = file.split("/");
	const name = segments.at(-1);
	const folders = segments.slice(0, -1);
	if (!countsAsCode(file)) return "docs";
	if (ASSET_NAME.test(name)) return "asset";
	if (HARNESS_PATHS.some((pattern) => pattern.test(file))) return "harness";
	if (/^(AGENTS|CLAUDE)\.md$/.test(name)) return "harness";
	if (GENERATED_PATHS.some((pattern) => pattern.test(file))) return "generated";
	if (folders.some((folder) => FIXTURE_SEGMENT.test(folder))) return "fixture";
	if (
		folders.some((folder) => TEST_SEGMENT.test(folder)) ||
		TEST_NAME.test(name)
	)
		return "test";
	if (/^(\.github|scripts|infra|tools)\//.test(file)) return "tooling";
	if (/^(apps|packages)\/[^/]+\/scripts\//.test(file)) return "tooling";
	// A file at the root whose name starts with a dot (.nvmrc, .mcp.json, .yarnrc.yml).
	if (folders.length === 0 && name.startsWith(".")) return "config";
	if (
		folders.some((folder) => CONFIG_SEGMENT.test(folder)) ||
		CONFIG_NAME.test(name)
	)
		return "config";
	return "product";
}

// ---------------------------------------------------------------------------------------------
// The diff.

/**
 * Parses `git diff -z --raw --no-abbrev --numstat`. `files` holds the line counts of each path (null
 * for a binary file) and `from` for a rename; `objects` holds, for each new path, its new mode and
 * its old and new object (null when there is none). The raw records come first.
 */
export function parseDiff(text) {
	const parts = text.split("\0");
	const files = [];
	const objects = new Map();
	const none = (object) => (/^0+$/.test(object) ? null : object);
	const count = (value) => (value === "-" ? null : Number(value));
	for (let index = 0; index < parts.length; index += 1) {
		const record = parts[index];
		if (!record) continue;
		const raw = /^:\d+ (\d+) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(record);
		if (raw) {
			// A rename or a copy names two paths; the second is the new one.
			const step = raw[4] === "R" || raw[4] === "C" ? 2 : 1;
			objects.set(parts[index + step], {
				mode: raw[1],
				// A gitlink points into a separate repository, never a blob here.
				old: record.startsWith(":160000 ") ? null : none(raw[2]),
				object: none(raw[3]),
			});
			index += step;
			continue;
		}
		const match = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(record);
		if (!match)
			throw new Error(
				`unexpected record of git diff --raw --numstat: ${JSON.stringify(record)}`,
			);
		const entry = { added: count(match[1]), deleted: count(match[2]) };
		if (match[3] === "") {
			entry.from = parts[index + 1];
			entry.path = parts[index + 2];
			index += 2;
			if (entry.from === undefined || entry.path === undefined)
				throw new Error("a rename record has no paths");
		} else {
			entry.path = match[3];
		}
		files.push(entry);
	}
	return { files, objects };
}

function gitRun(
	repository,
	args,
	{ input, encoding = "utf8", allow = [0], timeout } = {},
) {
	const result = spawnSync("git", args, {
		cwd: repository,
		// English messages: numstat reads git's warning that it skipped rename detection, and git
		// translates its messages into the language of the user.
		env: { ...process.env, LC_ALL: "C" },
		encoding,
		input,
		timeout,
		maxBuffer: 1024 * 1024 * 1024,
	});
	if (result.error || !allow.includes(result.status)) {
		const detail =
			String(result.stderr || "").trim() ||
			result.error?.message ||
			`exit code ${result.status}`;
		throw new Error(
			`git ${args.find((arg) => !arg.startsWith("-"))} failed: ${detail}`,
		);
	}
	return result;
}

export const gitText = (repository, args, options) =>
	gitRun(repository, args, options).stdout;

/** The contents of objects, from one `git cat-file --batch`. */
export function readObjects(repository, objects) {
	if (objects.length === 0) return new Map();
	const input = Buffer.from(`${objects.join("\n")}\n`);
	const output = gitRun(repository, ["cat-file", "--batch"], {
		input,
		encoding: "buffer",
	}).stdout;
	const contents = new Map();
	let offset = 0;
	for (const object of objects) {
		const end = output.indexOf(10, offset);
		const header = output.toString("utf8", offset, end).split(" ");
		if (header[1] === "missing")
			throw new Error(`object ${object} is not in this clone`);
		const size = Number(header[2]);
		contents.set(object, output.subarray(end + 1, end + 1 + size));
		offset = end + 1 + size + 1;
	}
	return contents;
}

// A line longer than this counts as one line for each LINE_WIDTH characters: a whole program on
// one line must not count as one line.
export const LONG_LINE = 1000;
export const LINE_WIDTH = 100;

/** The lines of a text: CR LF, CR and LF each end a line. A line end at the end starts no new line. */
const splitLines = (text) =>
	text === "" ? [] : text.replace(/(?:\r\n|\r|\n)$/, "").split(/\r\n|\r|\n/);

/**
 * The added lines of a file as the size of a pull request counts them where git cannot: the lines of the new text that
 * the old text does not hold (as many times), each line end counted, and a long line counted as
 * one line for each LINE_WIDTH characters. With no old text, every line counts.
 */
export function countLines(text, oldText = "") {
	const before = splitLines(oldText);
	const after = splitLines(text);
	const left = new Map();
	for (const line of before)
		left.set(line, (left.get(line) ?? 0) + 1);
	let count = 0;
	for (const line of after) {
		const times = left.get(line) ?? 0;
		if (times > 0) left.set(line, times - 1);
		else
			count +=
				line.length > LONG_LINE ? Math.ceil(line.length / LINE_WIDTH) : 1;
	}
	// ceiling: occurrence counts miss moves. Preserve a nonzero lower bound
	// for reordered code. Use an ordered diff if exact move sizes are needed.
	if (!count) {
		let next = 0;
		for (const line of after) {
			next = before.indexOf(line, next);
			if (next < 0) return 1;
			next++;
		}
	}
	return count;
}

/** The text of a file: UTF-16 by its byte order mark or by NUL bytes in every other place, else UTF-8. */
export function decodeText(buffer) {
	const even = (bytes) => bytes.subarray(0, bytes.length - (bytes.length % 2));
	if (buffer[0] === 0xff && buffer[1] === 0xfe)
		return even(buffer.subarray(2)).toString("utf16le");
	if (buffer[0] === 0xfe && buffer[1] === 0xff)
		return Buffer.from(even(buffer.subarray(2)))
			.swap16()
			.toString("utf16le");
	let [nulAtEven, nulAtOdd] = [0, 0];
	for (let index = 0; index < buffer.length; index += 1)
		if (buffer[index] === 0) index % 2 === 0 ? nulAtEven++ : nulAtOdd++;
	// Most characters of UTF-16 text put a NUL on one side; a character such as U+4E00 puts one on
	// the other side, so a few there do not change the reading.
	const half = buffer.length / 4;
	if (nulAtOdd > half && nulAtEven * 10 < nulAtOdd)
		return even(buffer).toString("utf16le");
	if (nulAtEven > half && nulAtOdd * 10 < nulAtEven)
		return Buffer.from(even(buffer)).swap16().toString("utf16le");
	return buffer.toString("utf8");
}

/**
 * True when a text that git reads as binary is binary data (a spreadsheet, an archive, an image
 * with no known name), not source code with a stray byte: more than 1 in 100 characters (and
 * more than 8) are not text, such as bytes that are no UTF-8 or control characters.
 */
export function isBinaryData(text) {
	let other = 0;
	for (const char of text) {
		const code = char.codePointAt(0);
		if (code === 0xfffd || (code < 32 && (code < 9 || code > 13))) other += 1;
	}
	return other > Math.max(8, text.length / 100);
}

/** A carriage return that ends a line by itself, which git reads as a character inside a line. */
const BARE_CR = /\r(?!\n)/;

/** Why the count of git does not hold for a code file, else null. */
function uncountable(file, text) {
	if (file.added === null) return "git reads it as binary";
	if (BARE_CR.test(text)) return "a carriage return ends a line";
	if (splitLines(text).some((line) => line.length > LONG_LINE))
		return `a line is over ${LONG_LINE} characters`;
	return null;
}

/**
 * The numstat of a diff, as CI reads it: renames detected, the attributes of the base, submodule
 * changes shown. A file that a rename moves into product from any other kind, or into test,
 * tooling or harness from a kind that `codeLinesAdded` does not count, counts as new: all of its
 * lines are added, not only the lines that changed in the move. For a code file that git cannot count by its LF line ends, the check counts the
 * added lines itself (countLines); `counted` says why. It counts lost lines itself too when the whole file is
 * gone or a bare carriage return ended them.
 */
export function numstat(repository, base, head) {
	// The attributes come from the base, so a pull request cannot add `*.ts -diff` to its own
	// .gitattributes and make its product lines count as binary, nor mark them linguist-generated.
	// `ignore = all` in .gitmodules cannot hide a submodule change either. The global option
	// --attr-source needs Git 2.42 or later (`check-attr --source` needs 2.40).
	const diff = (...args) =>
		gitRun(repository, [
			`--attr-source=${base}`,
			"diff",
			"--no-relative",
			"-z",
			"--no-ext-diff",
			"--no-textconv",
			"--ignore-submodules=none",
			...args,
			base,
			head,
		]);
	// One run with rename detection gives the counts and the objects, so the paths pair the same
	// way. The rename-limit warning is on stderr of a run that succeeds.
	const result = diff("--raw", "--no-abbrev", "--numstat", "-M");
	const { files, objects } = parseDiff(result.stdout);
	const marks = baseMarks(repository, base, [
		...new Set(files.flatMap((file) => [file.path, file.from].filter(Boolean))),
	]);
	const kindAt = (file) => markedKind(kindOf(file), marks.get(file));
	for (const file of files) {
		file.kind = kindAt(file.path);
		if (file.from) file.fromKind = kindAt(file.from);
	}
	// A file that moves into a kind that counts, from a kind that does not, counts all its lines: a
	// reviewer reads it as new. So does a file that moves into product from any other kind.
	const counts = (kind) => CODE_KINDS.includes(kind);
	const inFull = files.filter((file) => {
		if (!file.from) return false;
		const from = file.fromKind;
		return (
			(file.kind === "product" && from !== "product") ||
			(counts(file.kind) && !counts(from))
		);
	});
	// The reverse move removes the entire source from the code count.
	const removed = files.filter(file => counts(file.fromKind) && !counts(file.kind));
	if (inFull.length || removed.length) {
		// The whole diff again, without rename detection, and no paths on the command line: a path
		// can read as a glob or as pathspec magic, and thousands of them pass the length limit.
		const whole = new Map(
			parseDiff(diff("--numstat", "--no-renames").stdout).files.map((file) => [
				file.path,
				file,
			]),
		);
		for (const file of inFull)
			if (whole.has(file.path)) file.added = whole.get(file.path).added;
		for (const file of removed)
			if (whole.has(file.from)) file.deleted = whole.get(file.from).deleted;
	}
	const candidates = files.filter((file) => {
		const entry = objects.get(file.path);
		// Not a deleted file, a submodule or a symbolic link.
		return (
			counts(file.kind) &&
			entry?.object &&
			entry.mode.startsWith("100")
		);
	});
	const contents = readObjects(repository, [
		...new Set(candidates.map((file) => objects.get(file.path).object)),
	]);
	const read = candidates.map((file) => ({
		file,
		text: decodeText(contents.get(objects.get(file.path).object)),
	}));
	// A file that git reads as binary and that holds binary data has no lines to count; it gets a
	// warning instead, so that a reviewer sees it.
	for (const { file, text } of read)
		if (file.added === null && isBinaryData(text)) file.binaryData = true;
	const counted = read
		.filter(({ file }) => !file.binaryData)
		.map((entry) => ({ ...entry, why: uncountable(entry.file, entry.text) }))
		.filter((entry) => entry.why);
	// The old text only for those files; a file that counts in full counts as new.
	const old = (file) =>
		inFull.includes(file) ? null : objects.get(file.path).old;
	const lostFrom = files.filter((file) => counts(file.fromKind ?? file.kind) && old(file));
	const oldContents = readObjects(repository, [
		...new Set([...counted.map(({ file }) => file), ...lostFrom].map(old).filter(Boolean)),
	]);
	for (const file of lostFrom) {
		const before = decodeText(oldContents.get(old(file)));
		const gone = file.deleted === null || !objects.get(file.path)?.object || removed.includes(file);
		// Git counts the lines that a surviving file lost, unless a bare carriage return ended them.
		if (!gone && !BARE_CR.test(before)) continue;
		const after = read.find(entry => entry.file === file)?.text ?? "";
		if (!isBinaryData(before)) file.deleted = Math.max(file.deleted ?? 0, countLines(before, after));
	}
	for (const { file, text, why } of counted) {
		// Never fewer than git counts: the check only adds what git cannot see.
		const added = countLines(
			text,
			old(file) ? decodeText(oldContents.get(old(file))) : "",
		);
		if (added > (file.added ?? 0)) Object.assign(file, { added, counted: why });
	}
	return {
		files,
		renamesSkipped: /rename detection was skipped/.test(result.stderr),
	};
}

/**
 * The marks that the attributes of the base give each path: `generated` for
 * `linguist-generated` or `linguist-vendored`, and `binary` for `-diff` (which `binary` sets): a
 * file that is no text.
 */
function baseMarks(repository, base, paths) {
	const marks = new Map();
	if (paths.length === 0) return marks;
	const parts = gitText(
		repository,
		[
			"check-attr",
			`--source=${base}`,
			"-z",
			"--stdin",
			"linguist-generated",
			"linguist-vendored",
			"diff",
		],
		{ input: `${paths.join("\0")}\0` },
	).split("\0");
	for (let index = 0; index + 2 < parts.length; index += 3) {
		const [file, attribute, value] = parts.slice(index, index + 3);
		const mark = marks.get(file) ?? {};
		if (
			(attribute === "linguist-generated" ||
				attribute === "linguist-vendored") &&
			(value === "set" || value === "true")
		)
			mark.generated = true;
		if (attribute === "diff" && value === "unset") mark.binary = true;
		marks.set(file, mark);
	}
	return marks;
}

/**
 * The kind of a path that the base marks: generated for any kind but documents, and an asset for a
 * product path that is no text. A synced skill copy is harness by its path and generated by its mark.
 */
function markedKind(kind, mark) {
	if (mark?.generated && kind !== "docs") return "generated";
	if (kind === "product" && mark?.binary) return "asset";
	return kind;
}

/** The kind of a file of the diff: the marks of the base win over the path. */
const kindOfFile = (file) => file.kind ?? kindOf(file.path);

/** The inputs of the size and of the check for a pull request of documents alone: added lines by kind, and whether any file counts as code. */
export function measure(files) {
	const addedByKind = {};
	const deletedByKind = {};
	const productFiles = [];
	const countedByCheck = [];
	const binaryData = [];
	let codeChanged = false;
	for (const file of files) {
		const kind = kindOfFile(file);
		const added = file.added ?? 0;
		addedByKind[kind] = (addedByKind[kind] ?? 0) + added;
		const oldKind = file.fromKind ?? (file.from ? kindOf(file.from) : kind);
		deletedByKind[oldKind] = (deletedByKind[oldKind] ?? 0) + (file.deleted ?? 0);
		if (kind === "product" && added > 0)
			productFiles.push({ path: file.path, added });
		if (kind === "product" && file.counted)
			countedByCheck.push({ path: file.path, added, why: file.counted });
		if (kind === "product" && file.binaryData) binaryData.push(file.path);
		if (countsAsCode(file.path) || (file.from && countsAsCode(file.from)))
			codeChanged = true;
	}
	const order = (left, right) =>
		right.added - left.added || left.path.localeCompare(right.path);
	return {
		files: files.length,
		productAdded: addedByKind.product ?? 0,
		addedByKind,
		deletedByKind,
		productFiles: productFiles.sort(order),
		countedByCheck: countedByCheck.sort(order),
		binaryData: binaryData.sort(),
		codeChanged,
		docsOnly: files.length > 0 && !codeChanged,
	};
}

/**
 * The lines that a pull request adds to product, test, tooling and harness files: the lines that a
 * reviewer reads. Generated files, assets, fixtures, configuration and documents do not count.
 */
export function codeLinesAdded(measured) {
	const addedByKind = measured?.addedByKind ?? {};
	return CODE_KINDS.reduce((sum, kind) => sum + (addedByKind[kind] ?? 0), 0);
}

/**
 * Deterministic `size:*`, `type:*`, and `tier:*` labels for a pull request from its measured diff,
 * PR metadata (`title`, `author`), commits, and optional linked issue (`type`, `priority`, `effort`,
 * `labels`, `tracker`).
 */
export function expectedPrLabels({
	measured,
	pullRequest = {},
	commits = [],
	issue = null,
} = {}) {
	for (const counts of [measured?.addedByKind, measured?.deletedByKind]) {
		if (!counts || typeof counts !== "object" || Array.isArray(counts))
			throw new Error("Supply measured.addedByKind and measured.deletedByKind");
		for (const [kind, count] of Object.entries(counts)) {
			if (!LINE_KINDS.has(kind)) throw new Error(`Unknown line kind: ${kind}`);
			if (!Number.isSafeInteger(count) || count < 0)
				throw new Error("Supply non-negative integer line counts by kind");
		}
	}
	const codeAdded = codeLinesAdded(measured);
	const size =
		codeAdded <= SIZE_SMALL_MAX
			? "size:S"
			: codeAdded <= SIZE_WARN_OVER
				? "size:M"
				: "size:L";

	const headline = String(pullRequest?.title ?? "").trim();
	const prefix =
		/^([a-z]+)(?:\([^)]*\))?!?:/i.exec(headline)?.[1]?.toLowerCase() ?? null;
	if (issue != null) validateIssueFields(issue);
	const workIssue = issue && !issue.tracker ? issue : null;
	const issueTypeLabel = workIssue
		? (ISSUE_TYPE_TO_PR_TYPE.get(workIssue.type) ?? null)
		: null;
	let type = null;
	if (
		issueTypeLabel === "type:qol" ||
		issueTypeLabel === "type:task" ||
		issueTypeLabel === "type:investigation"
	) {
		type = issueTypeLabel;
	} else if (prefix === "fix") {
		type = "type:bug";
	} else if (prefix === "feat") {
		type = "type:feature";
	} else if (prefix && MAINTENANCE_PREFIXES.has(prefix)) {
		type = "type:maintenance";
	} else if (issueTypeLabel) {
		type = issueTypeLabel;
	}

	// A refactor that only deletes code is still code work, so it does not get `tier:T1`.
	const deletedByKind = measured?.deletedByKind ?? {};
	const codeKindsDeleted = CODE_KINDS.reduce((sum, kind) => sum + (deletedByKind[kind] ?? 0), 0);
	const urgent = workIssue?.priority === "Urgent";
	const result = (model, rule) => ({ size, type, model, rule, all: [size, type, model].filter(Boolean) });
	if (onlyUpdateBot(pullRequest, commits)) {
		return result("tier:T1", 1);
	} else if (urgent) {
		// An Urgent issue gets `tier:T3` before any other rule, as the table says.
		return result("tier:T3", 2);
	} else if (!type) {
		return result(null, null);
	} else if (
		(size === "size:L" &&
			(type === "type:maintenance" || type === "type:investigation")) ||
		(workIssue?.effort === "L" &&
			(workIssue?.type === "Maintenance" ||
				workIssue?.type === "Investigation"))
	) {
		return result("tier:T4", 3);
	} else if (
		type === "type:feature" ||
		type === "type:investigation" ||
		workIssue?.type === "Feature" ||
		workIssue?.type === "Investigation" ||
		size === "size:L" ||
		(size === "size:M" && (type === "type:bug" || type === "type:task")) ||
		workIssue?.effort === "L" ||
		(workIssue?.effort === "M" &&
			(workIssue?.type === "Bug" || workIssue?.type === "Task"))
	) {
		return result("tier:T3", 4);
	} else if (
		size === "size:S" &&
		type === "type:maintenance" &&
		codeAdded === 0 &&
		codeKindsDeleted === 0
	) {
		return result("tier:T1", 5);
	}

	return result("tier:T2", 6);
}

/** Plans additions and removals for the managed `size:*`, `type:*`, and `tier:*` PR label families. */
export function planPrLabels(currentLabels = [], expected) {
	if (!expected.model) throw new Error("Supply a recognized PR title prefix or linked issue type");
	// The listed size and type labels and every tier-family label are managed. A hand-added
	// `type:security` stays.
	const managed = new Set([
		...PR_SIZE_LABELS,
		...PR_TYPE_LABELS,
		...PR_MODEL_LABELS,
	]);
	const current = currentLabels.filter(
		(label) => managed.has(label) || isTierFamily(label),
	);
	const wanted = expected.all ?? [expected.size, expected.type, expected.model];
	const add = wanted.filter((label) => !current.includes(label));
	const remove = current.filter((label) => !wanted.includes(label));
	return {
		current,
		expected: wanted,
		add,
		remove,
		inSync: add.length === 0 && remove.length === 0,
	};
}

// The carry-forward: a reviewed commit covers the head. .github/the-code-review-pass.md, point 5: "A counted pass
// covers the head until a push changes a file that counts as code in the diff of the pull request
// against its merge base." A merge of main or a rebase that keeps the change needs no new pass.
//
// First check for newly reviewable paths, then Git applies the change that the pass read (from its own main to the commit)
// to the main that the head stands on, the way a merge of main or a rebase would. When the code
// files of that result are the same as those of the head, every line of code at the head was
// reviewed, or came from main. Any other change (a new line, a moved line, a changed mode, a
// conflict resolved by hand) needs a new pass.

/** The full hash that `spec` names in this clone, else null. */
export function revision(repository, spec) {
	const result = spawnSync("git", ["rev-parse", "--verify", "--quiet", spec], {
		cwd: repository,
		encoding: "utf8",
	});
	return result.status === 0 ? result.stdout.trim() : null;
}

export function hasCommit(repository, commit) {
	return revision(repository, `${commit}^{commit}`) !== null;
}

// The kinds of conflict of `git merge-tree` that leave a file whose content nobody reviewed, by
// the type field of its message. The types of a directory rename (where git suggests a new place
// for a file, "directory rename suggested", "(directory rename collision)") move a file; the
// tree comparison sees what the person did with it.
const CONFLICT_KINDS =
	/^CONFLICT \((?:contents|binary|submodule\b[^)]*|modify\/delete|delete\/modify|rename\/delete|rename\/rename|rename involved in collision|distinct types|distinct modes|file\/directory)\)/;

// Exit 1 with no output: the two share no history.
export const mergeBases = (repository, left, right) =>
	gitText(repository, ["merge-base", "--all", left, right], { allow: [0, 1] })
		.split(/\r?\n/)
		.filter(Boolean);

/** The paths of the diff, both sides of a rename, with the lines of no file read. */
export function changedPaths(repository, fork, head) {
	return gitText(repository, [
		"diff",
		"--no-relative",
		"--name-only",
		"-z",
		"--no-renames",
		"--no-ext-diff",
		"--no-textconv",
		"--ignore-submodules=none",
		fork,
		head,
	])
		.split("\0")
		.filter(Boolean);
}

/**
 * The merge of the change that `reviewed` made since `reviewedFork` into `headFork`, compared
 * with the head: { changed, conflicted }, the files that count as code and differ, and those of
 * them where the merge has a conflict. A conflict in a code file counts as a change, also one
 * that leaves a clean file in the tree (modify/delete, binary, submodule, two renames): nobody
 * reviewed its resolution.
 */
function compareMerge(
	repository,
	reviewed,
	reviewedFork,
	headFork,
	head,
) {
	// Replay can carry a documentation edit through a base rename into a code path.
	if (reviewedFork !== headFork) {
		const seen = new Set(changedPaths(repository, reviewedFork, reviewed));
		const added = changedPaths(repository, headFork, head)
			.filter(path => countsAsCode(path) && !seen.has(path));
		if (added.length) return { changed: added, conflicted: [] };
	}
	const merge = gitRun(
		repository,
		[
			`--attr-source=${headFork}`,
			"merge-tree",
			"--write-tree",
			"-z",
			"--name-only",
			`--merge-base=${reviewedFork}`,
			reviewed,
			headFork,
		],
		{ allow: [0, 1] },
	);
	const parts = merge.stdout.split("\0");
	const conflicted = new Set();
	if (merge.status === 1) {
		// After the tree: the conflicted paths, an empty part, then each message as the number of
		// its paths, the paths, its type and its text.
		let index = parts.indexOf("", 1) + 1;
		while (index > 0 && index < parts.length - 1) {
			const count = Number(parts[index]);
			if (!Number.isInteger(count) || count < 0) break;
			const files = parts.slice(index + 1, index + 1 + count);
			const type = parts[index + 1 + count] ?? "";
			if (CONFLICT_KINDS.test(type))
				for (const file of files) conflicted.add(file);
			index += count + 3;
		}
	}
	const differ = gitText(repository, [
		`--attr-source=${headFork}`,
		"diff",
		"--no-relative",
		"--name-only",
		"-z",
		"--no-renames",
		"--no-ext-diff",
		"--no-textconv",
		"--ignore-submodules=none",
		parts[0],
		head,
	]).split("\0");
	const changed = [...new Set([...differ, ...conflicted])]
		.filter((file) => file && countsAsCode(file))
		.sort();
	return {
		changed,
		conflicted: changed.filter((file) => conflicted.has(file)),
	};
}

// Use the reviewed merge base from the report. Recomputing it against a
// rewound base would credit the reviewer with files they never read.
export function codeChangedSince(repository, base, reviewed, head, reviewedFork) {
	const forks = mergeBases(repository, head, base);
	if (forks.length !== 1 || !mergeBases(repository, reviewed, reviewedFork).includes(reviewedFork))
		throw new Error("Cannot establish review ancestry. Run a fresh pass at the head.");
	return compareMerge(repository, reviewed, reviewedFork, forks[0], head);
}

/**
 * A commit that the update bot of the pull request wrote and nobody changed: its author is the
 * author of the pull request, which is a bot, and its committer is that bot or web-flow. A commit
 * of another bot, or one that names a bot in a pull request of a person, is not.
 * GitHub commits the work of Dependabot as "web-flow", so that it can sign it. Renovate does the
 * same when it commits through the API, and otherwise commits under its own login.
 * Limit: GitHub takes both logins from the commit emails, which anyone can set, so a commit with
 * the emails of the bot is taken for the bot.
 */
export const byUpdateBot = (commit, pullRequest) =>
	UPDATE_BOTS.has(pullRequest.author) &&
	commit.author === pullRequest.author &&
	(commit.committer === commit.author || commit.committer === "web-flow");

/**
 * True when Dependabot or Renovate opened the pull request and made every commit of `commits`. Such
 * a pull request gets tier T1, but still needs review for code changes. A commit that a person made, amended or merged (also "Update branch")
 * makes it false.
 */
export function onlyUpdateBot(pullRequest, commits) {
	return (
		commits.length > 0 &&
		commits.every((commit) => byUpdateBot(commit, pullRequest))
	);
}

/**
 * True when the module at `moduleUrl` is the script that node runs. Real paths on both sides: a
 * symlink or an 8.3 short name in the path must not turn a script into a silent no-op. A test
 * runs the script through a symlink.
 */
export function isEntryPoint(moduleUrl) {
	const realPath = (file) => {
		try {
			return fs.realpathSync(file);
		} catch {
			return path.resolve(file);
		}
	};
	return (
		Boolean(process.argv[1]) &&
		realPath(process.argv[1]) === realPath(fileURLToPath(moduleUrl))
	);
}
