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

// ceiling: the first 100 issues a merge closes. More would read as undeclared; page them then.
// ceiling: the first 100 commits. A closing keyword in a later one is not seen; page them then.
const FACTS = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){
  closingIssuesReferences(first:100){nodes{number repository{nameWithOwner}}}
  commits(first:100){nodes{commit{message}}}}}}`;

/**
 * `github` reads: `pull(number)` with its rendered `body_html`, `closing(number)` for the issue
 * numbers a merge will close, `commits(number)` for its commit messages, and `issue(number)`, null
 * when there is nothing there.
 */
export function check(number, repo, github) {
  const pull = github.pull(number);
  // Dependabot's description is release notes, full of other repositories' numbers. Other apps,
  // coding agents among them, write their own and are held to the rule.
  if (pull.user?.login === "dependabot[bot]") return [];
  const base = pull.base?.ref;
  const isDefault = base === pull.base?.repo?.default_branch;
  const read = readPullRequest({ title: pull.title, html: pull.body_html, closing: github.closing(number), commits: github.commits(number), isDefault }, repo);
  const open = new Set(
    [...new Set([...read.uncovered, ...read.commitCloses, ...read.mixed])].filter((n) => {
      const issue = github.issue(n);
      return issue !== null && !issue.pull_request && issue.state === "open";
    }),
  );
  return problems(read, open, { base, isDefault });
}

function reader(repo) {
  const { run, graphql } = ghClient(NAME);
  const [owner, name] = repo.split("/");
  const read = (path, ...headers) => JSON.parse(run("gh", ["api", path, ...headers]));
  // One read for both lists, so they describe the same moment.
  let asked;
  const facts = (number) => {
    if (asked) return asked;
    const answer = graphql(FACTS, { owner, name, number });
    const pull = answer.data?.repository?.pullRequest;
    if (!pull?.closingIssuesReferences?.nodes || !pull.commits?.nodes) throw new Error(`could not read what #${number} closes: ${JSON.stringify(answer.errors ?? answer)}`);
    return (asked = pull);
  };
  return {
    pull: (number) => read(`repos/${repo}/pulls/${number}`, "-H", "Accept: application/vnd.github.full+json"),
    closing: (number) =>
      facts(number)
        .closingIssuesReferences.nodes.filter((node) => node.repository.nameWithOwner.toLowerCase() === repo.toLowerCase())
        .map((node) => node.number),
    commits: (number) => facts(number).commits.nodes.map((node) => node.commit.message),
    issue: (number) => {
      try {
        return read(`repos/${repo}/issues/${number}`);
      } catch (error) {
        // A number in a title that is nothing here. Any other failure must not pass the check.
        if (/HTTP 404|HTTP 410/.test(error.message)) return null;
        throw error;
      }
    },
  };
}

function main(argv) {
  const at = argv.indexOf("--repo");
  const repo = at === -1 ? process.env.GITHUB_REPOSITORY : argv[at + 1];
  const number = Number(argv[0]);
  if (!repo || !Number.isInteger(number) || number < 1) {
    process.stderr.write(`usage: node scripts/${NAME}.mjs <pull request number> [--repo owner/name]\n`);
    return 2;
  }
  let found;
  try {
    found = check(number, repo, reader(repo));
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
