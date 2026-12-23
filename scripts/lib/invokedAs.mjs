/**
 * Whether this process was started as `node <...>/<script>`, so a script module can run its CLI
 * when executed and stay importable by tests. `script` is the path from the repo root, such as
 * `scripts/agent.mjs`, matched as whole path segments (`myscripts/agent.mjs` is not it); Node
 * always gives argv[1] as an absolute path. Windows separators are normalised first, and on
 * Windows and macOS, where paths are case-insensitive, so is the comparison.
 *
 * Two scripts cannot import this and keep a copy of the rule: `commit-msg.mjs`, which a git hook
 * runs wherever that one file exists, and `ledger-issues.mjs`, whose workflow starts only when that
 * file changes. `tests/unit/scriptInvocation.test.ts` runs both copies against this one, which is
 * why `invokedAs` takes a stand-in for `process`.
 */

/**
 * A path as a file system on `platform` compares it: Windows and macOS ignore case by default.
 * @param {string} [platform]
 * @returns {(path: string) => string}
 */
export const caseFolder = (platform = process.platform) =>
  platform === "win32" || platform === "darwin" ? (path) => path.toLowerCase() : (path) => path;

/**
 * @param {string} script
 * @param {{ argv: (string | undefined)[], platform: string }} [at] `process`, or a stand-in for it
 */
export const invokedAs = (script, { argv, platform } = process) => {
  if (!argv[1]) return false;
  const fold = caseFolder(platform);
  return fold(argv[1].replace(/\\/g, "/")).endsWith(fold(`/${script}`));
};
