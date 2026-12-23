import fs from "node:fs";
import path from "node:path";

/**
 * The command and arguments to spawn for `cmd`. On Windows `npm` and `npx` are `.cmd` files, which
 * Node starts only through a shell, and a shell gets the arguments joined unquoted. So their
 * scripts run through node itself.
 *
 * ceiling: npm and npx only. Any other `.cmd` (yarn, pnpm) still fails to start on Windows.
 *
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ platform?: string, execPath?: string, npmExecpath?: string, exists?: (file: string) => boolean }} [options]
 * @returns {[string, string[]]}
 */
export function resolveCommand(cmd, args, options = {}) {
  const {
    platform = process.platform,
    execPath = process.execPath,
    npmExecpath = process.env.npm_execpath,
    exists = fs.existsSync,
  } = options;
  if (platform !== "win32" || (cmd !== "npm" && cmd !== "npx")) return [cmd, args];

  const { basename, dirname, join } = path.win32;
  const folders = [join(dirname(execPath), "node_modules", "npm", "bin")];
  // Set by npm to its own script, and by yarn and pnpm to theirs.
  if (npmExecpath && basename(npmExecpath) === "npm-cli.js") folders.unshift(dirname(npmExecpath));

  const cli = folders.map((folder) => join(folder, `${cmd}-cli.js`)).find((file) => exists(file));
  return cli ? [execPath, [cli, ...args]] : [cmd, args];
}
