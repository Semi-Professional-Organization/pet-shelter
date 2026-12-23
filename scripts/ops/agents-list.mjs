#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BENCH_PATH = join(REPO_ROOT, "docs", "bench.md");
const WRITES = new Set(["no", "docs", "yes"]);

/*
 * The roster and the agent ID map are fixed tables this repository defines. Each reader
 * takes only its own level-2 section of docs/bench.md. A data row starts and ends with `|`
 * and has no escaped pipes. A roster row has six content cells and a fully bold name. An
 * agent ID row has two cells: a plain name and a backticked lowercase hyphenated ID. A row
 * that starts with `|` and breaks these rules fails loudly.
 *
 * Limits: the reader reads this fixed layout line by line, not Markdown. It skips a line that
 * does not start with `|`, so a row indented by spaces or written without its leading pipe is
 * skipped, not refused. It also skips any line that starts with `| --- |`. A row skipped in one
 * table only still fails, because the join below needs the same names in both tables. A
 * specialist skipped in both tables drops out of `node scripts/ops/agents-list.mjs`; the three-tree roster
 * test in packages/tests/infra/specialist-routing-policy.test.ts then fails, because the
 * profile has no roster row. A change to either layout must update this reader and its test.
 */
const ROSTER_HEADER =
	"| Specialist | Specialty | Writes | Owns | Engage when | Do not use for |";
const AGENT_IDS_HEADER = "| Specialist | Agent ID |";

function section(markdown, title) {
	const heading = `\n## ${title}\n`;
	const start = markdown.indexOf(heading);
	if (start === -1) throw new Error(`docs/bench.md has no '## ${title}' section`);
	const rest = markdown.slice(start + heading.length);
	const end = rest.indexOf("\n## ");
	return end === -1 ? rest : rest.slice(0, end);
}

function cellsOf(line, kind, want) {
	const trimmed = line.trimEnd();
	if (!trimmed.endsWith("|")) {
		throw new Error(`${kind} row must end with '|': ${line}`);
	}
	const cells = trimmed.slice(1, -1).split("|").map((cell) => cell.trim());
	if (cells.length !== want) {
		throw new Error(`${kind} row has ${cells.length} cells, want ${want}: ${line}`);
	}
	return cells;
}

export function parseRoster(markdown) {
	const rows = [];
	for (const line of section(markdown, "The roster").split("\n")) {
		if (!line.startsWith("|")) continue;
		if (line === ROSTER_HEADER) continue;
		if (line.startsWith("| --- |")) continue;
		if (!line.startsWith("| **")) {
			throw new Error(`roster row is not bold: ${line}`);
		}
		const cells = cellsOf(line, "roster", 6);
		if (!/^\*\*[^*]+\*\*$/.test(cells[0])) {
			throw new Error(`roster name is not bold: ${cells[0]}`);
		}
		const name = cells[0].slice(2, -2).trim();
		const specialty = cells[1];
		const writes = cells[2];
		if (!name || !specialty || !WRITES.has(writes)) {
			throw new Error(`invalid roster row: ${line}`);
		}
		rows.push({ name, specialty, writes });
	}

	if (rows.length === 0) {
		throw new Error("docs/bench.md has no roster rows");
	}
	if (new Set(rows.map((row) => row.name)).size !== rows.length) {
		throw new Error("roster names are not unique");
	}
	return rows;
}

export function parseAgentIds(markdown) {
	const entries = [];
	for (const line of section(markdown, "Agent IDs").split("\n")) {
		if (!line.startsWith("|")) continue;
		if (line === AGENT_IDS_HEADER) continue;
		if (line.startsWith("| --- |")) continue;
		const [name, idCell] = cellsOf(line, "agent ID", 2);
		if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(name)) {
			throw new Error(`agent ID name is not a plain name: ${name}`);
		}
		if (!/^`[a-z0-9]+(-[a-z0-9]+)*`$/.test(idCell)) {
			throw new Error(`agent ID is not a backticked lowercase hyphenated ID: ${idCell}`);
		}
		entries.push({ name, id: idCell.slice(1, -1) });
	}

	if (entries.length === 0) {
		throw new Error("docs/bench.md has no agent ID rows");
	}
	if (new Set(entries.map((entry) => entry.name)).size !== entries.length) {
		throw new Error("agent ID names are not unique");
	}
	if (new Set(entries.map((entry) => entry.id)).size !== entries.length) {
		throw new Error("agent IDs are not unique");
	}
	return entries;
}

/** Joins the roster to the agent ID map by short name, in the same order in both tables. */
export function joinAgentIds(roster, agentIds) {
	const ids = new Map(agentIds.map((entry) => [entry.name, entry.id]));
	const rosterNames = new Set(roster.map((row) => row.name));
	for (const row of roster) {
		if (!ids.has(row.name)) {
			throw new Error(`roster name has no row in '## Agent IDs': ${row.name}`);
		}
	}
	for (const entry of agentIds) {
		if (!rosterNames.has(entry.name)) {
			throw new Error(`'## Agent IDs' name has no roster row: ${entry.name}`);
		}
	}
	roster.forEach((row, index) => {
		if (agentIds[index].name !== row.name) {
			throw new Error(
				`'## Agent IDs' row ${index + 1} is ${agentIds[index].name}, want ${row.name} in roster order`,
			);
		}
	});
	return roster.map((row) => ({ id: ids.get(row.name), ...row }));
}

export function formatRoster(rows) {
	const nameWidth = Math.max("Specialist".length, ...rows.map((row) => row.name.length));
	const specialtyWidth = Math.max(
		"Specialty".length,
		...rows.map((row) => row.specialty.length),
	);
	const writesWidth = Math.max("Writes".length, ...rows.map((row) => row.writes.length));
	const idWidth = Math.max("Agent ID".length, ...rows.map((row) => row.id.length));
	const lines = [
		`${"Specialist".padEnd(nameWidth)}  ${"Specialty".padEnd(specialtyWidth)}  ${"Writes".padEnd(writesWidth)}  Agent ID`,
		`${"-".repeat(nameWidth)}  ${"-".repeat(specialtyWidth)}  ${"-".repeat(writesWidth)}  ${"-".repeat(idWidth)}`,
	];
	for (const row of rows) {
		lines.push(
			`${row.name.padEnd(nameWidth)}  ${row.specialty.padEnd(specialtyWidth)}  ${row.writes.padEnd(writesWidth)}  ${row.id}`,
		);
	}
	return lines.join("\n");
}

export function readRoster() {
	const markdown = readFileSync(BENCH_PATH, "utf8");
	return joinAgentIds(parseRoster(markdown), parseAgentIds(markdown));
}

function main(argv) {
	if (argv.includes("--help") || argv.includes("-h")) {
		console.log("Usage: node scripts/ops/agents-list.mjs [--json]");
		return 0;
	}
	const rows = readRoster();
	if (argv.includes("--json")) {
		console.log(JSON.stringify(rows, null, 2));
		return 0;
	}
	console.log(formatRoster(rows));
	return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		process.exitCode = main(process.argv.slice(2));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}
