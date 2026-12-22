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
  // A bot's description is release notes, full of other repositories' numbers.
  if (pull.user?.type === "Bot") return [];
  const read = readPullRequest(pull, repo);
  const open = new Set(
    read.uncovered.filter((n) => {
      const issue = get(`repos/${repo}/issues/${n}`);
      return issue !== null && !issue.pull_request && issue.state === "open";
    }),
  );
  return problems(read, open);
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
  const found = check(number, repo, (path) => {
    try {
      return rest("GET", path);
    } catch (error) {
      // A number that is nothing here, such as a colour. Any other failure must not pass the check.
      if (/HTTP 404|HTTP 410/.test(error.message)) return null;
      throw error;
    }
  });
  for (const line of found) process.stdout.write(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}${line}\n`);
  if (found.length === 0) process.stdout.write("Every open issue this pull request names is declared.\n");
  return found.length === 0 ? 0 : 1;
}

if (invokedAs(`scripts/${NAME}.mjs`)) process.exitCode = main(process.argv.slice(2));
