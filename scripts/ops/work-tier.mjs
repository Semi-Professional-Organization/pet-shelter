#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { expectedPrLabels, isEntryPoint, ISSUE_TYPE_TO_PR_TYPE } from "../ci/lib/pr-facts.mjs";

export function issueTier(issue) {
	const { type, priority, effort, labels = [], subIssueCount } = issue;
	if (subIssueCount !== undefined && (!Number.isSafeInteger(subIssueCount) || subIssueCount < 0))
		throw new Error("Supply subIssueCount as a non-negative integer");
	if (!Array.isArray(labels) || labels.some(label => typeof label !== "string"))
		throw new Error("Supply labels as an array of names");
	const missing = ["type", "priority", "effort"].filter(key => !issue[key]);
	const result = (tier, rule) => ({ tier, rule, missing: tier ? [] : missing });
	if (type === "Task" && labels.includes("tracking") && !priority && !effort) {
		if (subIssueCount === undefined) return { tier: null, rule: 0, missing: ["subIssueCount"] };
		if (subIssueCount > 0) return result("T4", 0);
	}
	if (missing.length) return result(null, 0);
	if (!ISSUE_TYPE_TO_PR_TYPE.has(type) || !["Urgent", "High", "Medium", "Low"].includes(priority)
		|| !["S", "M", "L"].includes(effort))
		throw new Error("Invalid issue type, priority or effort");
	if (priority === "Urgent") return result("T3", 1);
	if (effort === "L" && (type === "Maintenance" || type === "Investigation"))
		return result("T4", 2);
	if (type === "Feature" || type === "Investigation" || effort === "L"
		|| (effort === "M" && (type === "Bug" || type === "Task")))
		return result("T3", 3);
	if (effort === "S" && type === "Maintenance" && labels.includes("documentation"))
		return result("T1", 4);
	return result("T2", 5);
}

export function classify(kind, input) {
	if (input.sensitive !== undefined && typeof input.sensitive !== "boolean")
		throw new Error("Supply sensitive as a boolean");
	let result;
	if (kind === "issue") {
		result = issueTier(input);
	} else if (kind === "pr") {
		const { model, rule } = expectedPrLabels(input);
		const missing = model ? [] : ["type"];
		if (input.issue && !input.issue.tracker && rule !== 1 && rule !== 2) {
			for (const field of ["type", "priority", "effort"])
				if (!input.issue[field]) missing.push("issue." + field);
		}
		result = { tier: model ? model.slice("tier:".length) : null, rule, missing };
	} else {
		throw new Error("Usage: node scripts/ops/work-tier.mjs <issue|pr> < input.json");
	}
	if (input.sensitive) result.editMinimum = result.tier === "T4" ? "T4" : "T3";
	return result;
}

if (isEntryPoint(import.meta.url)) {
	try {
		console.log(JSON.stringify(classify(process.argv[2], JSON.parse(readFileSync(0, "utf8")))));
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
