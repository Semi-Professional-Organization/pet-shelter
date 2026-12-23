import { readFileSync } from "node:fs";
import { parseRoster, parseAgentIds } from "../../ops/agents-list.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { selectStatus } from "../../ops/review-status.mjs";

test("a late older pass cannot hide a higher pass on the same PR", () => {
	const older = { description: "PR #7, pass 2, read abc, no open blockers", state: "success" };
	const higher = { description: "PR #7, pass 3, read abc, 1 open", state: "failure" };
	const repost = { description: "PR #7, pass 3, read abc, no open blockers", state: "success" };
	const other = { description: "PR #8, pass 4, read abc, 1 open", state: "failure" };
	const waiver = { description: "PR #7, waived by owner: unavailable", state: "success" };
	assert.equal(selectStatus([other, older, higher], 7), higher);
	assert.equal(selectStatus([repost, higher], 7), repost);
	assert.equal(selectStatus([waiver, higher], 7), waiver);
	assert.equal(selectStatus([older, waiver, higher], 7), older);
	assert.equal(selectStatus([other], 7), null);
});

test("the specialist tables parse identically after Windows checkout", () => {
	const lf = readFileSync(new URL("../../../docs/bench.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
	for (const parse of [parseRoster, parseAgentIds])
		assert.deepEqual(parse(lf.replaceAll("\n", "\r\n")), parse(lf));
});
