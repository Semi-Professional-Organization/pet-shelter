#!/usr/bin/env node
/**
 * Set each open issue's type, Priority, Effort and labels from a file.
 *
 * `.github/issue-fields.json` is the source of truth: a run makes GitHub match it, so a value changed
 * on GitHub is put back unless it is pulled into the file first. A value the file leaves out is left
 * alone; `null` clears it. Parents and sub-issue links are
 * `issue-groups.mjs`'s; the `ledger` and `group` labels belong to the scripts that add them.
 * Rationale: `tasks/decisions/2026-12-23-issue-fields-are-set-from-a-file.md`.
 *
 * Usage:
 *   node scripts/issue-fields.mjs                  # dry run of your working copy: change nothing
 *   node scripts/issue-fields.mjs --pull           # add new open issues to the file, drop closed ones
 *   node scripts/issue-fields.mjs --pull 57 58     # the same, and take GitHub's values for #57 and #58
 *   node scripts/issue-fields.mjs --apply          # make GitHub match the file on the default branch
 *
 * `--apply` reads the file from the default branch after a fetch, never the working copy, and finishes
 * by reading GitHub again: that plan must be empty, or it says what is left and fails.
 * Needs git and an authenticated `gh`, and nothing from `node_modules`.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { canApply, ghClient } from "./lib/gh.mjs";
import { invokedAs } from "./lib/invokedAs.mjs";
import { CONFIG_PATH, FIELDS, formatAction, formatConfig, planFields, pull, validateConfig, validateShape } from "./lib/issueFields.mjs";
import { hasGroupLabel } from "./lib/issueGroups/plan.mjs";

const { run, graphql, rest } = ghClient("issue-fields");
const write = (line = "") => process.stdout.write(`${line}\n`);

const USAGE =
  "usage: node scripts/issue-fields.mjs [--apply | --pull [issue numbers]]\n" +
  `  Makes each open issue's type, Priority, Effort and labels match ${CONFIG_PATH}.\n` +
  "  Without --apply it prints the plan for your working copy and changes nothing.\n" +
  "  --pull adds new open issues to your working copy's file and drops closed ones; numbers after it\n" +
  "  are overwritten with GitHub's values.\n" +
  "  --apply uses the file on the default branch and fails unless GitHub then matches it.\n";

const ISSUES_QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    viewerPermission
    issues(first: 100, after: $after, states: [OPEN]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id number title issueType { name } subIssuesSummary { total }
        labels(first: 100) { nodes { name } }
        issueFieldValues(first: 50) { nodes { ... on IssueFieldSingleSelectValue { name field { ... on IssueFieldSingleSelect { name } } } } }
      }
    }
  }
}`;

const CATALOG_QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { labels(first: 100) { totalCount nodes { name } } }
  organization(login: $owner) {
    issueTypes(first: 50) { nodes { name isEnabled } }
    issueFields(first: 50) { nodes { ... on IssueFieldSingleSelect { id name options { id name } } } }
  }
}`;

const SET_FIELDS = `mutation($issueId: ID!, $issueFields: [IssueFieldCreateOrUpdateInput!]!) {
  setIssueFieldValue(input: { issueId: $issueId, issueFields: $issueFields }) { issue { number } }
}`;

/** Any GraphQL error stops the run: a partial read would plan changes from values it did not see. */
const strict = ({ data, errors = [] }) => {
  if (errors.length > 0) throw new Error(`GitHub: ${errors[0].message}`);
  return data;
};

export function readIssues(ask, { owner, name }) {
  const issues = [];
  let permission = null;
  for (let after = null; ; ) {
    const { repository } = strict(ask(ISSUES_QUERY, { owner, name, after }));
    permission = repository.viewerPermission;
    for (const node of repository.issues.nodes) {
      const field = (wanted) => node.issueFieldValues.nodes.find((value) => value?.field?.name === wanted)?.name;
      issues.push({
        id: node.id,
        number: node.number,
        title: node.title,
        type: node.issueType?.name,
        priority: field(FIELDS.priority),
        effort: field(FIELDS.effort),
        labels: node.labels.nodes.map((label) => label.name),
        hasChildren: node.subIssuesSummary.total > 0,
      });
    }
    if (!repository.issues.pageInfo.hasNextPage) return { issues, permission };
    after = repository.issues.pageInfo.endCursor;
  }
}

export function readCatalog(ask, { owner, name }) {
  const { repository, organization } = strict(ask(CATALOG_QUERY, { owner, name }));
  // ceiling: one page of labels; page through them if the repository ever holds more than 100.
  if (repository.labels.totalCount > repository.labels.nodes.length) throw new Error("the repository has over 100 labels; readCatalog reads one page");
  const fields = {};
  for (const [key, title] of Object.entries(FIELDS)) {
    const node = organization.issueFields.nodes.find((field) => field?.name === title);
    if (!node) throw new Error(`the organization has no single-select issue field named "${title}"`);
    fields[key] = node;
  }
  return {
    types: organization.issueTypes.nodes.filter((type) => type.isEnabled).map((type) => type.name),
    labels: repository.labels.nodes.map((label) => label.name),
    priority: fields.priority.options.map((option) => option.name),
    effort: fields.effort.options.map((option) => option.name),
    fields,
  };
}

/** Writes one issue's changes. Labels go one way each, so one added meanwhile by anyone else stays. */
export function applyAction(send, repo, action, catalog) {
  const path = `repos/${repo}/issues/${action.number}`;
  const values = [];
  for (const change of action.changes) {
    if (change.field === "type") send("PATCH", path, { type: change.to });
    else if (change.field === "labels") {
      if (change.add.length > 0) send("POST", `${path}/labels`, { labels: change.add });
      for (const label of change.remove) {
        try {
          send("DELETE", `${path}/labels/${encodeURIComponent(label)}`);
        } catch (error) {
          // Someone else took it off since the plan was read, which is what the plan wanted.
          if (!/HTTP 404/.test(error.message)) throw error;
        }
      }
    } else {
      const field = catalog.fields[change.field];
      const option = field.options.find(({ name }) => name === change.to);
      values.push(option ? { fieldId: field.id, singleSelectOptionId: option.id } : { fieldId: field.id, delete: true });
    }
  }
  // Through REST's body, because `gh api graphql -f` cannot carry a list of objects.
  if (values.length > 0) strict(send("POST", "graphql", { query: SET_FIELDS, variables: { issueId: action.id, issueFields: values } }));
}

function report(plan) {
  write(plan.actions.length === 0 ? "  in sync, nothing to do" : plan.actions.map(formatAction).join("\n"));
  for (const note of plan.notes) write(`  note: ${note}`);
  if (plan.unlisted.length > 0) {
    write(`\n${plan.unlisted.length} open issues are not in the file (--pull adds them):`);
    for (const issue of plan.unlisted) write(`  #${issue.number} ${issue.title}`);
  }
}

function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(USAGE);
    return;
  }
  const [mode, ...rest_] = argv;
  const take = rest_.map(Number);
  const known = mode === undefined || (mode === "--apply" && rest_.length === 0) || (mode === "--pull" && rest_.every((arg) => /^[1-9]\d*$/.test(arg)));
  if (!known) {
    process.stderr.write(`cannot read these arguments: ${argv.join(" ")}\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  const apply = mode === "--apply";

  const path = `${run("git", ["rev-parse", "--show-toplevel"])}/${CONFIG_PATH}`;
  const { nameWithOwner: repo, defaultBranchRef } = JSON.parse(run("gh", ["repo", "view", "--json", "nameWithOwner,defaultBranchRef"]));
  const [owner, name] = repo.split("/");
  const branch = defaultBranchRef.name;
  const catalog = readCatalog(graphql, { owner, name });
  const { issues, permission } = readIssues(graphql, { owner, name });

  if (mode === "--pull") {
    const missing = take.filter((number) => !issues.some((issue) => issue.number === number));
    if (missing.length > 0) throw new Error(`${missing.map((number) => `#${number}`).join(", ")} not open here; nothing was written`);
    const parents = issues.filter((issue) => take.includes(issue.number) && hasGroupLabel(issue.labels));
    if (parents.length > 0) throw new Error(`${parents.map((issue) => `#${issue.number}`).join(", ")} is a group parent, managed by issue-groups.mjs; nothing was written`);
    const current = existsSync(path) ? validateShape(JSON.parse(readFileSync(path, "utf8"))) : { issues: {} };
    const next = pull(current, issues, take);
    writeFileSync(path, formatConfig(next));
    write(`issue-fields: wrote ${Object.keys(next.issues).length} open issues to ${CONFIG_PATH}`);
    report(planFields(next, issues));
    // GitHub allows what the file may not hold (two model/ labels, a type since switched off), and one
    // such entry would stop the next --apply for every issue. Say so now, before it is committed.
    validateConfig(next, catalog);
    return;
  }

  run("git", ["fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  let published = null;
  try {
    published = run("git", ["show", `origin/${branch}:${CONFIG_PATH}`]);
  } catch {
    // not merged yet
  }
  if (apply && published === null) throw new Error(`${CONFIG_PATH} is not on origin/${branch} yet; merge it before --apply`);
  const text = apply ? published : readFileSync(path, "utf8");
  // Line endings differ by checkout (core.autocrlf), not by content.
  const same = (a, b) => a.replace(/\r\n/g, "\n").trim() === (b ?? "").replace(/\r\n/g, "\n").trim();
  if (!same(text, published)) write(`issue-fields: planning your working copy, which differs from origin/${branch}; --apply uses origin/${branch}.`);
  const config = validateConfig(JSON.parse(text), catalog);
  const plan = planFields(config, issues);
  write(`issue-fields: ${Object.keys(config.issues).length} issues in ${apply ? `origin/${branch}` : "your working copy"}, ${issues.length} open in ${repo}`);
  report(plan);
  if (!apply) {
    if (plan.actions.length > 0) write(`\nDry run: ${plan.actions.length} issues would change, nothing did. --apply uses origin/${branch}.`);
    return;
  }
  if (plan.actions.length === 0) return;
  if (!canApply(permission)) throw new Error(`--apply needs write access to ${repo}, and this account has ${permission}; nothing was changed`);

  write();
  for (const [done, action] of plan.actions.entries()) {
    try {
      applyAction(rest, repo, action, catalog);
    } catch (error) {
      throw new Error(`#${action.number} may be half set; ${done} of ${plan.actions.length} issues were finished before it. Run again to continue.\n${error.message}`);
    }
    write(`  set #${action.number}`);
  }
  const after = planFields(config, readIssues(graphql, { owner, name }).issues);
  if (after.actions.length > 0) {
    write(`\nGitHub still differs from the file after applying:\n${after.actions.map(formatAction).join("\n")}`);
    process.exitCode = 1;
    return;
  }
  for (const note of after.notes.filter((text) => !plan.notes.includes(text))) write(`  note: ${note}`);
  write(`\nVerified: a fresh read of GitHub matches the file${after.notes.length > 0 ? `, apart from the ${after.notes.length} notes above` : ""}.`);
}

if (invokedAs("scripts/issue-fields.mjs")) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`issue-fields: ${error.message}\n`);
    process.exit(1);
  }
}
