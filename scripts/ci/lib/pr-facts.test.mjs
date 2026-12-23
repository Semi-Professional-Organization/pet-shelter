import assert from "node:assert/strict";
import test from "node:test";
import { expectedPrLabels, measure, planPrLabels } from "./pr-facts.mjs";
import { issueTier, classify } from "../../ops/work-tier.mjs";

const tracker = { type: "Task", labels: ["tracking"], subIssueCount: 1 };
test("only complete trackers bypass missing inputs", () => {
	assert.deepEqual(issueTier(tracker), { tier: "T4", rule: 0, missing: [] });
	for (const change of [{ labels: [] }, { subIssueCount: 0 }, { type: "Bug" }])
		assert.deepEqual(issueTier({ ...tracker, ...change }), {
			tier: null, rule: 0, missing: ["priority", "effort"],
		});
	assert.deepEqual(issueTier({ priority: "Urgent" }).missing, ["type", "effort"]);
	assert.equal(issueTier({ ...tracker, priority: "Urgent" }).tier, null);
	assert.equal(issueTier({ type: "Maintenance", effort: "S", labels: ["documentation"] }).tier, null);
});

for (const [type, effort, tier, rule, priority = "Medium", labels = []] of [
	["Maintenance", "L", "T3", 1, "Urgent"],
	["Investigation", "L", "T4", 2],
	["Maintenance", "L", "T4", 2],
	["Feature", "S", "T3", 3],
	["Investigation", "S", "T3", 3],
	["Quality of life", "L", "T3", 3],
	["Bug", "M", "T3", 3],
	["Task", "M", "T3", 3],
	["Maintenance", "S", "T1", 4, "Low", ["documentation"]],
	["Maintenance", "S", "T2", 5],
	["Quality of life", "M", "T2", 5],
]) test(`issue ${type} ${effort} ${priority}`, () => {
	assert.deepEqual(issueTier({ type, effort, priority, labels }), { tier, rule, missing: [] });
});

const pr = (prefix, addedByKind, issue, deletedByKind = {}) => ({
	pullRequest: { title: prefix + ": Example" }, measured: { addedByKind, deletedByKind }, issue,
});
for (const [input, tier, rule] of [
	[pr("fix", { product: 100 }), "T2", 6],
	[pr("fix", { test: 100, harness: 1 }), "T3", 4],
	[pr("refactor", { tooling: 400 }), "T2", 6],
	[pr("chore", { harness: 401 }), "T4", 3],
	[pr("feat", { product: 401 }), "T3", 4],
	[pr("docs", { docs: 401, fixture: 500 }), "T1", 5],
	[pr("refactor", {}, null, { product: 1 }), "T2", 6],
	[pr("chore", { docs: 500 }, { type: "Feature", priority: "Medium", effort: "S" }), "T3", 4],
	[pr("fix", {}, { type: "Investigation", effort: "L", priority: "Medium" }), "T4", 3],
	[pr("fix", {}, { type: "Maintenance", effort: "L", priority: "Urgent" }), "T3", 2],
	[pr("chore", {}, { type: "Bug", effort: "M", priority: "Medium" }), "T3", 4],
	[pr("chore", {}, { type: "Task", effort: "L", priority: "Medium" }), "T3", 4],
]) test(`PR ${JSON.stringify(input)}`, () => {
	assert.deepEqual(classify("pr", input), { tier, rule, missing: [] });
});

test("bot-only precedes urgency, mixed commits do not", () => {
	for (const author of ["dependabot[bot]", "renovate[bot]"]) {
		const input = pr("chore", {}, { priority: "Urgent" });
		input.pullRequest.author = author;
		input.commits = [{ author, committer: "web-flow" }];
		assert.equal(classify("pr", input).rule, 1);
		input.commits.push({ author: "human", committer: "human" });
		assert.equal(classify("pr", input).rule, 2);
	}
});

test("one tier label, code-only size and separate sensitive edit minimum", () => {
	const input = pr("docs", { docs: 999 });
	const labels = expectedPrLabels(input);
	assert.equal(labels.size, "size:S");
	assert.deepEqual(planPrLabels(["model:old", "tier:T4"], labels).remove, ["model:old", "tier:T4"]);
	assert.deepEqual(classify("pr", { ...input, sensitive: true }),
		{ tier: "T1", rule: 5, missing: [], editMinimum: "T3" });
	assert.equal(classify("issue", { ...tracker, sensitive: true }).editMinimum, "T4");
	assert.throws(() => classify("pr", {}), /measured/);
});

test("real path classification excludes docs and fixtures but counts harness lines", () => {
	const input = pr("chore", {});
	input.measured = measure([
		{ path: "docs/guide.md", added: 401 },
		{ path: "tests/fixtures/input.ts", added: 500 },
	]);
	assert.equal(classify("pr", input).tier, "T1");
	input.measured = measure([{ path: ".agents/skills/midwife/SKILL.md", added: 401 }]);
	assert.equal(classify("pr", input).tier, "T4");
});

test("malformed input cannot silently qualify for a low tier", () => {
	assert.throws(() => issueTier({ type: "Maintenance", priority: "Low", effort: "S", labels: "not-documentation" }), /labels/);
	assert.throws(() => classify("pr", pr("chore", { product: -1 })), /count/);
	assert.throws(() => classify("pr", pr("fix", { test: "100" })), /count/);
});

test("repository Quality of Life spelling works for issues and linked PRs", () => {
	const issue = { type: "Quality of Life", priority: "Low", effort: "M" };
	assert.equal(issueTier(issue).tier, "T2");
	assert.equal(classify("pr", pr("chore", {}, issue)).tier, "T2");
});

test("unknown PR type needs evidence unless bot or urgency settles the tier", () => {
	const input = pr("unknown", {});
	for (const pullRequest of [{}, input.pullRequest]) {
		const facts = { ...input, pullRequest, commits: [{ message: "chore: unrelated" }] };
		assert.deepEqual(classify("pr", facts), { tier: null, rule: null, missing: ["type"] });
		assert.throws(() => planPrLabels([], expectedPrLabels(facts)), /type/);
	}
	input.issue = { priority: "Urgent" };
	assert.equal(classify("pr", input).rule, 2);
	const author = "renovate[bot]";
	input.pullRequest = { author };
	input.commits = [{ author, committer: author }];
	assert.equal(classify("pr", input).rule, 1);
});

test("tracker counts must be known nonnegative integers", () => {
	for (const subIssueCount of [true, 0.2, -1, "1", null])
		assert.throws(() => issueTier({ ...tracker, subIssueCount }), /subIssueCount/);
	assert.deepEqual(issueTier({ ...tracker, subIssueCount: undefined }).missing, ["subIssueCount"]);
});

test("unknown line kinds cannot silently lower the tier", () => {
	for (const input of [pr("chore", { products: 405 }), pr("docs", {}, null, { tests: 1 })])
		assert.throws(() => classify("pr", input), /kind/);
});

test("sensitive must be boolean when present", () => {
	for (const [kind, input] of [["issue", tracker], ["pr", pr("fix", {})]]) {
		for (const sensitive of ["false", "true", 0, null])
			assert.throws(() => classify(kind, { ...input, sensitive }), /sensitive/);
		assert.equal(classify(kind, { ...input, sensitive: false }).editMinimum, undefined);
	}
});

test("a provisional PR tier lists missing linked issue inputs", () => {
	const input = pr("fix", { product: 12 }, { type: "Bug", priority: "Medium" });
	assert.deepEqual(classify("pr", input), { tier: "T2", rule: 6, missing: ["issue.effort"] });
	input.issue.effort = "M";
	assert.deepEqual(classify("pr", input), { tier: "T3", rule: 4, missing: [] });
});

test("malformed linked facts cannot silently lower a PR tier", () => {
	const issue = { type: "Feature", priority: "Urgent", effort: "L", tracker: false };
	assert.equal(classify("pr", pr("chore", { product: 12 }, issue)).rule, 2);
	for (const invalid of [{ tracker: "false" }, { priority: "urgent" }, { effort: "XL" }, { type: "Other" }])
		assert.throws(() => classify("pr", pr("chore", { product: 12 }, { ...issue, ...invalid })), /linked issue/);
});
