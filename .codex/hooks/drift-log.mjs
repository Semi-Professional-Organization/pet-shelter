#!/usr/bin/env node

// This hook records working-tree drift after Codex shell commands and patches. It is
// observational, never an authorization boundary, and deliberately does not duplicate the
// agent-specific rules in `.claude/hooks/agent-guard.mjs`.

import { appendFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DRIFT = process.env.AGENT_DRIFT_LOG || join(tmpdir(), "codex-agent-drift.log");

function finish() {
  process.exit(0);
}

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  finish();
}

if (input.hook_event_name !== "PostToolUse") finish();

try {
  // The session a drift line belongs to. DRIFT is one shared append-only file across sessions,
  // days and checkouts, so without this field a reader cannot tell their own writes from a
  // concurrent session's.
  const session = String(input.session_id || "nosession").replace(/[^a-zA-Z0-9_.-]/g, "_");
  const state =
    process.env.AGENT_DRIFT_STATE || join(tmpdir(), `codex-agent-drift.${session}.state`);
  const agent = input.agent_type || "main";
  const tool = input.tool_name || "unknown";
  const { driftChanges } = await import("../../scripts/lib/driftChanges.mjs");
  // ceiling: the first matching tool establishes the baseline and is not attributed; add a
  // SessionStart baseline if this log ever becomes an enforcement or audit mechanism.
  const lines = driftChanges(input.cwd || process.cwd(), state).map(
    ({ path, status, gone }) =>
      `${new Date().toISOString()} ${session} ${agent} ${tool} ${status.trim()} ${JSON.stringify(path)}${gone ? " gone" : ""}\n`,
  );
  if (lines.length) appendFileSync(DRIFT, lines.join(""));
} catch {
  // Logging is best-effort and must never block the tool that already completed.
}

finish();
