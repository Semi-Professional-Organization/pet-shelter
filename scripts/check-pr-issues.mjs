#!/usr/bin/env node
/**
 * Fails a pull request that names an open issue without saying whether merging it closes the issue.
 * Reads GitHub and writes nothing. The rules are in `scripts/lib/prIssues.mjs`.
 *
 *   node scripts/check-pr-issues.mjs <pull request number> [--repo owner/name]
 */

import { ghClient } from "./lib/gh.mjs";
import { invokedAs } from "./lib/invokedAs.mjs";
import { problems, readPullRequest } from "./lib/prIssues.mjs";

const NAME = "check-pr-issues";

/** `get` answers one REST path, or null when GitHub has nothing there. */
export function check(number, repo, get) {
  const pull = get(`repos/${repo}/pulls/${number}`);
  if (!pull) throw new Error(`no pull request #${number} in ${repo}`);
  // Dependabot's description is release notes, full of other repositories' numbers. Other apps,
  // coding agents among them, write their own and are held to the rule.
  if (pull.user?.login === "dependabot[bot]") return [];
  const read = readPullRequest(pull, repo);
  const issue = (n) => {
    const found = get(`repos/${repo}/issues/${n}`);
    return found && !found.pull_request ? found : null;
  };
  // "This fixes #376's regression", where #376 is a pull request, declares nothing.
  const declared = read.noIssue || read.declaring.some((n) => issue(n) !== null);
  const open = new Set(read.uncovered.filter((n) => issue(n)?.state === "open"));
  return problems(read, { declared, open });
}

function main(argv) {
  const at = argv.indexOf("--repo");
  const repo = at === -1 ? process.env.GITHUB_REPOSITORY : argv[at + 1];
  const number = Number(argv[0]);
  if (!repo || !Number.isInteger(number) || number < 1) {
    process.stderr.write(`usage: node scripts/${NAME}.mjs <pull request number> [--repo owner/name]\n`);
    return 2;
  }
  const { rest } = ghClient(NAME);
  let found;
  try {
    found = check(number, repo, (path) => {
      try {
        return rest("GET", path);
      } catch (error) {
        // A number that is nothing here, such as a colour. Any other failure must not pass the check.
        if (/HTTP 404|HTTP 410/.test(error.message)) return null;
        throw error;
      }
    });
  } catch (error) {
    // 2, not 1: the description was not judged.
    process.stderr.write(`${NAME}: ${error.message}\n`);
    return 2;
  }
  for (const line of found) process.stdout.write(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}${line}\n`);
  if (found.length === 0) process.stdout.write("Every open issue this pull request names is declared.\n");
  return found.length === 0 ? 0 : 1;
}

if (invokedAs(`scripts/${NAME}.mjs`)) process.exitCode = main(process.argv.slice(2));
