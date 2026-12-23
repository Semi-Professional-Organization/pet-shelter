import { readFileSync } from "node:fs";
import {
	codeLinesAdded, isEntryPoint, measure, numstat, SIZE_SMALL_MAX, SIZE_WARN_OVER,
} from "../ci/lib/pr-facts.mjs";

// The parent verifies the runner and file sets before submitting the accepted report.
export function reviewRecord(repository, {
	report, pass, open, previousOpen, reason, detail, introduced = "not measured",
}) {
	for (const [name, value, min] of [["pass", pass, 1], ["open", open, 0]]) {
		if (!Number.isSafeInteger(value) || value < min) throw new Error(`Invalid ${name}`);
	}
	if (pass > 1) {
		if (!Number.isSafeInteger(previousOpen) || previousOpen < 0 ||
			!["blocker fix", "independent change", "new blocker", "coverage change"].includes(reason) ||
			typeof detail !== "string" || !detail.trim())
			throw new Error("Give previousOpen, a continuation reason and supporting detail");
		if (reason === "blocker fix" && previousOpen === 0)
			throw new Error("No previous blocker to fix. Stop after Low findings alone.");
	}
	const { commit: read, mergeBase, findings } = report;
	if (![read, mergeBase].every(sha => typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha)) ||
		!Array.isArray(findings)) throw new Error("Expected pinned commits and findings");
	const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
	for (const { severity } of findings) {
		if (typeof severity !== "string" || !Object.hasOwn(counts, severity))
			throw new Error("Invalid original severity");
		counts[severity]++;
	}
	if (typeof introduced !== "string" || !introduced.trim())
		throw new Error("Describe introduced findings or use not measured");
	const added = codeLinesAdded(measure(numstat(repository, mergeBase, read).files));
	return {
		pass, recordedAt: new Date().toISOString(), read, mergeBase, added,
		size: added <= SIZE_SMALL_MAX ? "S" : added <= SIZE_WARN_OVER ? "M" : "L",
		counts, open, introduced,
		...(pass > 1 ? { previousOpen, reason, detail } : {}),
		action: open === 0 ? "stop" : "resolve blockers",
	};
}

if (isEntryPoint(import.meta.url)) {
	const input = JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/, ""));
	console.log(JSON.stringify(reviewRecord(process.cwd(), input)));
}
