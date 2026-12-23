import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

/**
 * What the two drift hooks record, run as the harness runs them against scratch repositories. Both
 * take the list of changed paths from `scripts/lib/driftChanges.mjs`; these cases failed in one hook
 * or both while each kept its own copy.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const HOOKS = [
  ["Claude", ".claude/hooks/agent-guard.mjs"],
  ["Codex", ".codex/hooks/drift-log.mjs"],
] as const;

const scratch: string[] = [];
afterAll(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe.each(HOOKS)("the %s drift hook", (_name, hook) => {
  let repo: string;
  let side: string;
  let read: number;

  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const git = (...args: string[]) =>
    spawnSync(
      "git",
      ["-c", "user.email=t@example.invalid", "-c", "user.name=t", "-c", "core.autocrlf=false", "-c", "core.hooksPath=/dev/null", ...args],
      { cwd: repo, encoding: "utf8" },
    );
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-qm", message);
  };
  /** Runs the hook after a tool call and returns the paths it recorded for that call. */
  const after = (cwd = repo): string[] => {
    const log = join(side, "drift.log");
    execFileSync("node", [join(ROOT, hook)], {
      input: JSON.stringify({ hook_event_name: "PostToolUse", cwd, tool_name: "Bash", tool_input: {}, session_id: "s" }),
      env: {
        ...process.env,
        AGENT_GUARD_LOG: join(side, "guard.log"),
        AGENT_DRIFT_LOG: log,
        AGENT_DRIFT_STATE: join(side, "state"),
      },
    });
    const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
    const fresh = lines.slice(read);
    read = lines.length;
    return fresh.map((line) => line.split(" ").slice(5).join(" ").replace(/ gone$/, "").replace(/^"(.*)"$/, "$1")).sort();
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "drift-repo-"));
    side = mkdtempSync(join(tmpdir(), "drift-side-"));
    scratch.push(repo, side);
    read = 0;
    git("init", "-q", "-b", "main");
    write("shared.txt", "base\n");
    write("both.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n");
    write("sub/x.txt", "base\n");
    commit("base");
  });

  it("leaves out the files a conflicted merge brought in, and keeps the session's own", () => {
    git("switch", "-qc", "work");
    write("shared.txt", "work\n");
    write("both.txt", "1 work\n2\n3\n4\n5\n6\n7\n8\n9\n");
    commit("work");
    git("switch", "-q", "main");
    write("shared.txt", "main\n");
    write("both.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9 main\n");
    write("theirs.txt", "main\n");
    write("edited.txt", "main\n");
    rmSync(join(repo, "sub", "x.txt"));
    commit("main");
    git("switch", "-q", "work");
    after();

    expect(git("merge", "--no-edit", "main").status).toBe(1);
    expect(after()).toEqual(["shared.txt"]);

    write("edited.txt", "changed while merging\n");
    write("shared.txt", "resolved\n");
    git("add", "shared.txt", "edited.txt");
    expect(after()).toEqual(["edited.txt", "shared.txt"]);

    git("commit", "-qm", "merge");
    const committed = after();
    expect(committed).not.toContain("theirs.txt");
    expect(committed).not.toContain("both.txt");
    expect(committed).not.toContain("sub/x.txt");
  });

  it("reads the same tree from a subfolder", () => {
    after();
    write("sub/x.txt", "once\n");
    expect(after()).toEqual(["sub/x.txt"]);
    // Nothing changed: only the folder the shell stands in did.
    expect(after(join(repo, "sub"))).toEqual([]);
    write("sub/x.txt", "twice, and longer\n");
    expect(after(join(repo, "sub"))).toEqual(["sub/x.txt"]);
  });

  it("notices a second edit to a file whose name git would quote", () => {
    write("café file.txt", "once\n");
    after();
    write("café file.txt", "twice, and longer\n");
    expect(after()).toEqual(["café file.txt"]);
  });
});
