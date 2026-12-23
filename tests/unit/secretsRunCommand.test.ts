import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { resolveCommand } from "../../scripts/lib/npmCommand.mjs";

const NODE = "C:\\node\\node.exe";
const BESIDE_NODE = "C:\\node\\node_modules\\npm\\bin";

/** Resolves as on Windows, where only the named files exist. */
function onWindows(cmd: string, args: string[], files: string[], npmExecpath?: string) {
  return resolveCommand(cmd, args, {
    platform: "win32",
    execPath: NODE,
    npmExecpath,
    exists: (file: string) => files.includes(file),
  });
}

// #69: Node refuses to start `npm.cmd` without a shell (EINVAL), and with a shell it joins the
// arguments unquoted, so an `&` in one splits the command.
describe("the command `secrets:run` starts", () => {
  it.each(["npm", "npx"])("runs %s through node on Windows, arguments untouched", (cmd) => {
    const cli = `${BESIDE_NODE}\\${cmd}-cli.js`;

    expect(onWindows(cmd, ["start", "a&b"], [cli])).toEqual([NODE, [cli, "start", "a&b"]]);
  });

  it("prefers the npm that started the script to the one beside node", () => {
    const running = "D:\\npm\\bin\\npm-cli.js";
    const runningNpx = "D:\\npm\\bin\\npx-cli.js";
    const files = [running, runningNpx, `${BESIDE_NODE}\\npm-cli.js`, `${BESIDE_NODE}\\npx-cli.js`];

    expect(onWindows("npm", [], files, running)).toEqual([NODE, [running]]);
    expect(onWindows("npx", [], files, running)).toEqual([NODE, [runningNpx]]);
  });

  it("ignores another package manager's npm_execpath", () => {
    const cli = `${BESIDE_NODE}\\npm-cli.js`;
    const yarn = "D:\\yarn\\bin\\yarn.js";

    expect(onWindows("npm", [], [yarn, cli], yarn)).toEqual([NODE, [cli]]);
  });

  it("leaves the name alone when npm is not found, so the spawn reports it", () => {
    expect(onWindows("npm", ["start"], [])).toEqual(["npm", ["start"]]);
  });

  it("leaves any other command alone", () => {
    expect(onWindows("node", ["-v"], [])).toEqual(["node", ["-v"]]);
  });

  it("leaves npm alone off Windows", () => {
    const options = { platform: "linux", execPath: "/usr/bin/node", exists: () => true };

    expect(resolveCommand("npm", ["start"], options)).toEqual(["npm", ["start"]]);
  });

  // The real thing on whichever system runs the test: on Windows this is the spawn that failed.
  it("starts the npm installed here", () => {
    const [cmd, args] = resolveCommand("npm", ["--version"]);

    const result = spawnSync(cmd, args, { encoding: "utf-8", cwd: path.resolve(__dirname, "../..") });

    expect(result.error).toBeUndefined();
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
