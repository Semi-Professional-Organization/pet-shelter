#!/usr/bin/env node
/**
 * The code-review status of a pull request: one commit status, context `Code review`, on the head
 * of the pull request (AGENTS.md, "The code-review pass").
 *
 *   node scripts/ops/review-status.mjs post <pr> --read <the commit that the pass read> --pass <N> --open <K> --fork <reviewed merge-base SHA>
 *     Posts the status of counted pass N on the head of the pull request, which it takes from the
 *     API. When the head or merge base changes, post compares coverage first: it
 *     applies the change that the pass read to the base that the head stands on, and refuses when
 *     a file that counts as code differs from the head ("a head or merge base change after the pass on <read> affected
 *     <files>: run the pass at the head"). A push of documents, a clean merge of the base branch, a
 *     clean rebase and an amend that keeps the code leave no difference, so the pass covers the new
 *     head and post writes its status there. Point 5 of .github/the-code-review-pass.md gives the coverage rule.
 *     `success` ("PR #<pr>, pass N, read <commit>, fork <sha>, no open blockers") when K is 0, else `failure`
 *     ("PR #<pr>, pass N, read <commit>, fork <sha>, K open"). Every counted pass gets a status, so the status
 *     of the newest pass records progress without a pass cap. post refuses when the status of the head for this pull request names a higher pass
 *     than N: an older pass cannot replace a newer result for this pull request on this head. The
 *     same N is allowed as a re-post. A waiver cannot supersede open blockers.
 *     Use point 9 of .github/the-code-review-pass.md to count outstanding findings and to reconcile the status after a push
 *     or a finding disposition. If a pass still covers the head and its status is missing or stale,
 *     post with the same --read, the same N and the current K.
 *     `--sha` is the old name of `--read`.
 *   node scripts/ops/review-status.mjs waive <pr> --reason <text> --open <K> [--fetch-from <remote>]
 *     Posts `success` ("PR #<pr>, waived by owner: fork <sha>, <reason>") on the current head. Only the owner runs it:
 *     for "no independent pass ran" (point 2), never to clear known blockers. A later push
 *     needs a new waive or a post.
 *   node scripts/ops/review-status.mjs check <pr> [--open <K>] [--head <sha>] [--base <sha>] [--fetch-from <remote>]
 *     Exit 0 for no changed code with --open 0 or a successful current status for this PR and head.
 *     Exit 1 for missing or failing coverage, 2 for a command error. Run before merge.
 *     Count the highest pass on this head, newest first on ties.
 *     Serialize writes for a given PR. GitHub does not provide compare-and-set for statuses.
 *
 * Statuses are read with the commit statuses API, never with check runs: a check run belongs to
 * the app that made it, and the pass is a person's or a session's report.
 *
 * Limits:
 * - This command checks local policy. It cannot enforce a GitHub branch rule.
 * - The status says that a pass ran, which commit it read and how many findings it left open. It
 *   cannot say that the pass read the files that point 1 lists, or ran in a new context: the owner
 *   and the author check those.
 * - Anyone who can write commit statuses can post one. `waive` is the owner's by rule, not by
 *   permission, and post compares only the code: it cannot tell that a pass ran at --read.
 * - The refusal of a lower pass reads only the status of the head for this pull request. If that
 *   head has no counted status, post cannot detect a lower pass. Use the newest pass that
 *   covers the head under point 5 of .github/the-code-review-pass.md.
 * - A change of the base branch of a pull request (a retarget) needs a new pass, because the diff
 *   can then hold code that the pass never read. No status records the base branch name, so post and check
 *   cannot see a retarget: the rule is on the agent (.github/the-code-review-pass.md, point 5).
 * - A reset or a force-push back to a commit that already carries a success reuses that status. A
 *   newer failure on the head that was abandoned is not read.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import {
	codeChangedSince,
	countsAsCode,
	changedPaths,
	hasCommit,
	isEntryPoint,
	mergeBases,
	revision,
} from "../ci/lib/pr-facts.mjs";

export const CONTEXT = "Code review";
// GitHub refuses a status description of more than 140 characters.
export const DESCRIPTION_LIMIT = 140;
const WAIVER_PREFIX = "waived by owner: ";

// ---------------------------------------------------------------------------------------------
// The GitHub API. A test gives its own object with the same four methods.

function ghJson(args, { input, timeout = 60_000 } = {}) {
	const result = spawnSync("gh", args, {
		encoding: "utf8",
		input,
		timeout,
		maxBuffer: 256 * 1024 * 1024,
	});
	if (result.error || result.status !== 0)
		throw new Error(
			`gh api failed: ${String(result.stderr || "").trim() || result.error?.message || `exit code ${result.status}`}`,
		);
	return result.stdout;
}

const ndjson = (text) =>
	text
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line));

function repositoryName() {
	if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
	const name = ghJson(
		["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"],
		{ timeout: 30_000 },
	).trim();
	if (!name) throw new Error("gh could not name this repository");
	return name;
}

/** The four calls of this script, made with `gh api`. */
export function githubApi(repository = repositoryName()) {
	return {
		pull(number) {
			const raw = JSON.parse(
				ghJson(["api", `repos/${repository}/pulls/${number}`]),
			);
			return {
				head: raw.head?.sha ?? null,
				base: raw.base?.sha ?? null,
			};
		},
		/**
		 * The `Code review` statuses of a commit as [{ state, description }], newest first, as the
		 * API lists them.
		 */
		statuses(sha) {
			return ndjson(
				ghJson([
					"api",
					"--paginate",
					`repos/${repository}/commits/${sha}/statuses?per_page=100`,
					"--jq",
					`.[] | select(.context == "${CONTEXT}") | {state, description}`,
				]),
			);
		},
		post(sha, { state, description }) {
			ghJson([
				"api",
				"-X",
				"POST",
				`repos/${repository}/statuses/${sha}`,
				"-f",
				`state=${state}`,
				"-f",
				`context=${CONTEXT}`,
				"-f",
				`description=${description}`,
			]);
		},
	};
}

// ---------------------------------------------------------------------------------------------
// The commits of this clone. A commit that the clone lacks is fetched; a stalled fetch ends after
// two minutes.

function ensureCommits(repository, commits, fetchFrom) {
	for (const commit of commits) {
		if (hasCommit(repository, commit)) continue;
		if (fetchFrom)
			spawnSync("git", ["fetch", "--quiet", "--no-tags", fetchFrom, commit], {
				cwd: repository,
				timeout: 120_000,
			});
		if (!hasCommit(repository, commit))
			throw new Error(`commit ${commit} is not in this clone`);
	}
}

const shortHash = (sha) => sha.slice(0, 9);

// ---------------------------------------------------------------------------------------------
// The status of one pull request. Its description starts with "PR #<number>, ", and a status of
// a pass goes on with "pass <N>, ".

const prefix = (number) => `PR #${number}, `;

/** The API returns newest first. A late lower pass must not undo a newer decision. */
export function selectStatus(statuses, number, fork) {
	let selected = null;
	let waiver = null;
	for (const status of statuses) {
		const description = String(status.description ?? "");
		if (!description.startsWith(prefix(number))) continue;
		if (description.startsWith(prefix(number) + WAIVER_PREFIX)) {
			if (fork && !description.startsWith(prefix(number) + WAIVER_PREFIX + `fork ${fork}, `)) continue;
			if (!selected) waiver ??= status;
			continue;
		}
		const pass = passOf(status);
		if (pass === null) continue;
		if (!selected || pass > passOf(selected)) selected = status;
	}
	if (selected && (selected.state !== "success" || (fork && selected.description.includes(`, fork ${fork},`))))
		return selected;
	return waiver ?? selected;
}

export function ownStatus(api, sha, number) {
	return selectStatus(api.statuses(sha), number);
}

/** The pass number that a status names, else null (a waive). */
export function passOf(status) {
	const match = /^PR #\d+, pass (\d+), /.exec(status?.description ?? "");
	return match ? Number(match[1]) : null;
}

function fits(description) {
	if (description.length > DESCRIPTION_LIMIT)
		throw new Error(
			`the description is ${description.length - DESCRIPTION_LIMIT} characters too long: a status description holds ${DESCRIPTION_LIMIT} characters ("${description.slice(0, 60)}..."). Put the detail in the pull request.`,
		);
	return description;
}
const nameFiles = (files) =>
	files.slice(0, 5).join(", ") +
	(files.length > 5 ? ` and ${files.length - 5} more` : "");

// ---------------------------------------------------------------------------------------------
// check

/**
 * { exitCode, message }. `repository` is the directory where git runs and `api` the GitHub
 * calls. `head` and `base` default to the head and the base commit of the pull request.
 */
export function check(
	number,
	{ api, repository = process.cwd(), head, base, open, fetchFrom = "origin" } = {},
) {
	const pull = api.pull(number);
	head ??= pull.head;
	// A fork’s origin can have a different branch with the same name.
	base ??= pull.base;
	if (!head || !base)
		throw new Error(`the API gave no head or base commit for pull request ${number}`);
	if (head !== pull.head || base !== pull.base)
		return { exitCode: 1, message: "The pinned head or base differs from the current PR. Refresh the PR before checking coverage." };
	ensureCommits(repository, [head, base], fetchFrom);
	const [fork, other] = mergeBases(repository, base, head);
	if (other) throw new Error("Ambiguous merge base. Resolve the history before checking review.");
	if (!fork)
		throw new Error(
			`the head ${shortHash(head)} shares no history with the base ${shortHash(base)}`,
		);

	// A recorded failure survives a revert that leaves only documentation.
	const status = selectStatus(api.statuses(head), number, fork);
	if (open !== undefined && open !== 0)
		return { exitCode: 1, message: "Resolve all carried blockers before merging." };
	if (!status && !changedPaths(repository, fork, head).some(countsAsCode))
		return open === 0
			? { exitCode: 0, message: "No code or outstanding findings. No pass is needed." }
			: { exitCode: 1, message: "Reconcile earlier findings and supply --open 0 for an unreviewed docs-only head." };

	// b. The status of the head for this pull request, and of no other commit.
	const command = `node scripts/ops/review-status.mjs post ${number} --read <the commit that your last counted pass read> --pass <N> --open <K> --fork <reviewed merge-base SHA>`;
	if (!status)
		return {
			exitCode: 1,
			message: `The head ${shortHash(head)} has no \`${CONTEXT}\` status for PR #${number}. Post the status on the head: ${command}. After a docs push, a merge of the base branch or a rebase, run post again; it refuses when code changed.`,
		};
	if (passOf(status) !== null && !status.description.includes(`, fork ${fork},`))
		return { exitCode: 1, message: "Review status lacks the current merge base. Repost a covering pass with its original --fork or run a fresh pass." };
	if (status.state !== "success")
		return {
			exitCode: 1,
			message: `The \`${CONTEXT}\` status of the head ${shortHash(head)} is ${status.state} (${status.description ?? "no description"}). If the pass still covers the head and K changes, run post again with the same --read, the same pass number and the new K: ${command}.`,
		};
	return {
		exitCode: 0,
		message: `The head ${shortHash(head)} has its status: ${status.description}.`,
	};
}

// ---------------------------------------------------------------------------------------------
// post and waive

/**
 * Posts on the head the status of a pass that read `read`, when no file that counts as code
 * differs between the two (.github/the-code-review-pass.md, point 5).
 */
export function post(
	number,
	{ read, pass, open, fork },
	{ api, repository = process.cwd(), fetchFrom = "origin" },
) {
	const pull = api.pull(number);
	const head = pull.head;
	if (!head) throw new Error(`the API gave no head for pull request ${number}`);
	const given = read.toLowerCase();
	const commit =
		given.length === 40 ? given : revision(repository, `${given}^{commit}`);
	if (!commit)
		throw new Error(
			`${read} is not in this clone: give the whole hash of the commit that the pass read`,
		);
	const base = pull.base;
	if (!base || !/^[0-9a-f]{40}$/.test(fork ?? ""))
		throw new Error("Supply --fork with the full reviewed merge base SHA and check the PR base.");
	ensureCommits(repository, [commit, head, base, fork], fetchFrom);
	const [current, other] = mergeBases(repository, base, head);
	if (!current || other)
		throw new Error("Missing or ambiguous merge base. Run a fresh pass.");
	if (commit !== head || current !== fork) {
		const { changed, conflicted } = codeChangedSince(
			repository,
			base,
			commit,
			head,
			fork,
		);
		if (changed.length > 0)
			throw new Error(
				`a head or merge base change after the pass on ${shortHash(commit)} affected ${nameFiles(changed)}: run the pass at the head ${shortHash(head)}.${conflicted.length > 0 ? ` A merge with the base branch has a conflict in ${nameFiles(conflicted)}, and nobody reviewed its resolution.` : ""}`,
			);
	}
	const state = open === 0 ? "success" : "failure";
	const description = fits(
		`${prefix(number)}pass ${pass}, read ${shortHash(commit)}, fork ${current}, ${open === 0 ? "no open blockers" : `${open} open`}`,
	);
	// A waive names no pass, so it neither blocks this post nor is blocked by it.
	const passes = api.statuses(head).filter(status => passOf(status) !== null);
	const newer = passOf(selectStatus(passes, number));
	if (newer !== null && newer > pass)
		throw new Error(
			`the head ${shortHash(head)} has the status of pass ${newer} for PR #${number}: an older pass cannot replace a newer result for this pull request on this head. Post with --pass ${newer} or higher.`,
		);
	api.post(head, { state, description });
	return {
		exitCode: 0,
		message: `Posted ${CONTEXT} ${state} on the head ${shortHash(head)}: ${description}.${commit === head ? "" : " The head holds the code that the pass read."}`,
	};
}

export function waive(number, { reason, open }, { api, repository = process.cwd(), fetchFrom = "origin" }) {
	if (open !== 0) throw new Error("Reconcile all blockers across PR heads and supply --open 0 only when none remain.");
	const { head, base } = api.pull(number);
	if (!head || !base) throw new Error("Missing PR head or base.");
	ensureCommits(repository, [head, base], fetchFrom);
	const [fork, other] = mergeBases(repository, base, head);
	if (!fork || other) throw new Error("Cannot establish a single merge base for waiver.");
	const description = fits(`${prefix(number)}${WAIVER_PREFIX}fork ${fork}, ${reason}`);
	const previous = selectStatus(api.statuses(head), number, fork);
	if (passOf(previous) !== null && previous.state === "success" && previous.description.includes(`, fork ${fork},`))
		return { exitCode: 0, message: "A counted pass already covers this head and merge base." };
	if (previous && previous.state !== "success")
		throw new Error("A waiver cannot clear open blockers. Reconcile the counted pass first.");
	api.post(head, { state: "success", description });
	return {
		exitCode: 0,
		message: `Posted ${CONTEXT} success on ${shortHash(head)}: ${description}. Only the owner may run this command. A later push needs a new waive or a post.`,
	};
}

// ---------------------------------------------------------------------------------------------
// The command line.

const USAGE = [
	"Usage:",
	"  review-status.mjs post <pr> --read <the commit that the pass read> --pass <N> --open <K> --fork <reviewed merge-base SHA> [--fetch-from <remote>]",
	"      Posts on the head. It refuses when a file that counts as code differs between --read and the head.",
	"      K counts open Critical and High findings plus Mediums neither fixed nor owner-deferred. Include carryovers once. Exclude Low and evidence results (c) and (d).",
	"      See point 9 of .github/the-code-review-pass.md for counting K and reconciling the status after a push or finding disposition.",
	"      --sha is the old name of --read.",
	"      Before posting, it refuses if it sees a higher pass status for this pull request on the head.",
	"  review-status.mjs waive <pr> --reason <text> --open <K> [--fetch-from <remote>]   (only the owner runs it; a later push needs a new waive or a post)",
	"  review-status.mjs check <pr> [--open <K>] [--head <sha>] [--base <sha>] [--fetch-from <remote>]",
	"      Reads the status of the head for this pull request only (\"PR #<pr>, ...\").",
].join("\n");

const COMMANDS = {
	post: ["--fork", "--read", "--sha", "--pass", "--open", "--fetch-from"],
	waive: ["--reason", "--open", "--fetch-from"],
	check: ["--open", "--head", "--base", "--fetch-from"],
};

/** { command, number, options } or an Error that says what is wrong. */
export function parseArguments(argv) {
	const [command, number, ...rest] = argv;
	if (!Object.hasOwn(COMMANDS, command))
		throw new Error(`unknown command ${command ?? ""}\n${USAGE}`);
	const allowed = COMMANDS[command];
	if (!/^#?\d+$/.test(number ?? ""))
		throw new Error(`the pull request number is missing or wrong\n${USAGE}`);
	const options = {};
	for (let index = 0; index < rest.length; index += 2) {
		const given = rest[index];
		const value = rest[index + 1];
		if (!allowed.includes(given))
			throw new Error(`unknown option ${given} for ${command}\n${USAGE}`);
		if (value === undefined || value.startsWith("--"))
			throw new Error(`${given} needs a value`);
		const key = (given === "--sha" ? "--read" : given)
			.slice(2)
			.replace("-from", "From");
		if (key in options) throw new Error(`${given} is given twice`);
		options[key] = value;
	}
	const integer = (name, minimum) => {
		const raw = options[name] ?? "";
		const count = Number(raw);
		if (!/^\d+$/.test(raw) || !Number.isSafeInteger(count) || count < minimum)
			throw new Error(
				`--${name} needs a whole number from ${minimum} to ${Number.MAX_SAFE_INTEGER}`,
			);
		options[name] = count;
	};
	if (command === "waive" || (command === "check" && options.open !== undefined)) integer("open", 0);
	if (command === "post") {
		if (!/^[0-9a-f]{7,40}$/i.test(options.read ?? ""))
			throw new Error("--read needs a commit hash of 7 to 40 hexadecimal digits");
		integer("pass", 1);
		integer("open", 0);
	}
	if (command === "waive" && !String(options.reason ?? "").trim())
		throw new Error("--reason needs the reason of the owner");
	// A status description is one line.
	if (command === "waive" && /[\r\n]/.test(options.reason))
		throw new Error("--reason must be one line");
	// "#012" and "12" name one pull request, and its statuses say "PR #12".
	return { command, number: number.replace(/^#?0*(?=\d)/, ""), options };
}

/** Runs one command: { exitCode, message }. */
export function run(argv, { api, repository = process.cwd() } = {}) {
	const { command, number, options } = parseArguments(argv);
	api ??= githubApi();
	if (command === "post")
		return post(number, options, { api, repository, fetchFrom: options.fetchFrom });
	if (command === "waive")
		return waive(number, { reason: options.reason.trim(), open: options.open }, { api, repository, fetchFrom: options.fetchFrom });
	return check(number, {
		api,
		repository,
		head: options.head,
		open: options.open,
		base: options.base,
		fetchFrom: options.fetchFrom,
	});
}

/**
 * One workflow command line of GitHub Actions. The message can hold a status description that
 * anyone who can write statuses wrote, so its data is escaped as the Actions toolkit escapes it:
 * a line break cannot end the annotation and start another command.
 */
export function annotation(level, message) {
	const data = String(message)
		.replaceAll("%", "%25")
		.replaceAll("\r", "%0D")
		.replaceAll("\n", "%0A");
	return `::${level} title=Review coverage::${data}`;
}

/**
 * Appends the message to the job summary, which GitHub renders as Markdown. The message can hold a
 * status description that anyone who can write statuses wrote, so it goes in a fenced code block
 * whose fence is longer than any run of backticks in it: no line of the message can close the
 * block, and an image, a link or HTML in it shows as text.
 */
export function appendSummary(file, message) {
	const longest = Math.max(0, ...[...String(message).matchAll(/`+/g)].map(([run]) => run.length));
	const fence = "`".repeat(Math.max(3, longest + 1));
	fs.appendFileSync(file, `## Review coverage\n\n${fence}\n${message}\n${fence}\n`);
}

if (isEntryPoint(import.meta.url)) {
	const annotated = process.env.GITHUB_ACTIONS === "true";
	try {
		const { exitCode, message } = run(process.argv.slice(2));
		const level = exitCode === 0 ? "notice" : "error";
		console.log(annotated ? annotation(level, message) : message);
		if (annotated && process.env.GITHUB_STEP_SUMMARY)
			appendSummary(process.env.GITHUB_STEP_SUMMARY, message);
		process.exitCode = exitCode;
	} catch (error) {
		// The annotation keeps the first line, without the usage text that follows it.
		console.error(
			annotated ? annotation("error", error.message.split("\n")[0]) : error.message,
		);
		process.exitCode = 2;
	}
}
