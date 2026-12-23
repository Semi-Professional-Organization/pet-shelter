#!/usr/bin/env node
/**
 * Sync configured issue fields and derive tier:T1 through tier:T4 with issueTier.
 *
 * `.github/issue-fields.json` is the source of truth: a run makes GitHub match it, so a value changed
 * on GitHub is put back unless it is pulled into the file first. A value the file leaves out is left
 * alone; `null` clears it. Labels are additive except for model/ and tier assignments. Parents and sub-issue links are
 * `issue-groups.mjs`'s; the `ledger` and `group` labels belong to the scripts that add them.
 * Rationale: `tasks/decisions/2026-12-23-derive-issue-tiers.md`.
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
import { CONFIG_PATH, FIELDS, hasLabel, formatAction, formatConfig, planFields, pull, validateConfig, validateShape } from "./lib/issueFields.mjs";
import { hasGroupLabel } from "./lib/issueGroups/plan.mjs";

const { run, graphql, rest } = ghClient("issue-fields");
const write = (line = "") => process.stdout.write(`${line}\n`);

const USAGE =
  "usage: node scripts/issue-fields.mjs [--apply | --pull [issue numbers]]\n" +
  `  Syncs fields and adds configured labels from ${CONFIG_PATH}.\n` +
  "  Replaces model labels with derived tiers. With no arguments, preview only.\n" +
  "  --pull adds new open issues to your working copy's file and drops closed ones; numbers after it\n" +
  "  are overwritten with GitHub's values.\n" +
  "  --apply reads the default branch and requires all planned labels to exist.\n";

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

const LABELS = "labels(first: 100, after: $after) { totalCount pageInfo { hasNextPage endCursor } nodes { name } }";
const LABELS_QUERY = `query($owner: String!, $name: String!, $after: String) { repository(owner: $owner, name: $name) { ${LABELS} } }`;
const CATALOG_QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) { ${LABELS} }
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
        subIssueCount: node.subIssuesSummary.total,
      });
    }
    if (!repository.issues.pageInfo.hasNextPage) return { issues, permission };
    after = repository.issues.pageInfo.endCursor;
  }
}

export function readCatalog(ask, { owner, name }) {
  const { repository, organization } = strict(ask(CATALOG_QUERY, { owner, name }));
  const labels = [];
  for (let page = repository.labels; ; page = strict(ask(LABELS_QUERY, { owner, name, after: page.pageInfo.endCursor })).repository.labels) {
    labels.push(...page.nodes.map((label) => label.name));
    if (!page.pageInfo.hasNextPage) break;
  }
  // A plan from part of the list would call a label missing that exists, or miss one that does not.
  if (labels.length < repository.labels.totalCount) throw new Error(`read ${labels.length} of ${repository.labels.totalCount} labels; nothing was planned`);
  const fields = {};
  for (const [key, title] of Object.entries(FIELDS)) {
    const node = organization.issueFields.nodes.find((field) => field?.name === title);
    if (!node) throw new Error(`the organization has no single-select issue field named "${title}"`);
    fields[key] = node;
  }
  return {
    types: organization.issueTypes.nodes.filter((type) => type.isEnabled).map((type) => type.name),
    labels,
    priority: fields.priority.options.map((option) => option.name),
    effort: fields.effort.options.map((option) => option.name),
    fields,
  };
}

/** Writes one issue's changes. Labels go one way each, so one added meanwhile by anyone else stays. */
export function applyAction(send, repo, action, catalog) {
  const path = `repos/${repo}/issues/${action.number}`;
  const values = [];
  let labels;
  for (const change of action.changes) {
    if (change.field === "type") send("PATCH", path, { type: change.to });
    else if (change.field === "labels") labels = change;
    else {
      const field = catalog.fields[change.field];
      const option = field.options.find(({ name }) => name === change.to);
      values.push(option ? { fieldId: field.id, singleSelectOptionId: option.id } : { fieldId: field.id, delete: true });
    }
  }
  // Through REST's body, because `gh api graphql -f` cannot carry a list of objects.
  if (values.length > 0) strict(send("POST", "graphql", { query: SET_FIELDS, variables: { issueId: action.id, issueFields: values } }));
  // A failed field update must not publish a tier based on that update.
  if (!labels) return;
  if (labels.add.length > 0) send("POST", `${path}/labels`, { labels: labels.add });
  for (const label of labels.remove) {
    try {
      send("DELETE", `${path}/labels/${encodeURIComponent(label)}`);
    } catch (error) {
      // Someone else took it off since the plan was read, which is what the plan wanted.
      if (!/HTTP 404/.test(error.message)) throw error;
    }
  }
}

// Check the entire batch before the first mutation, including derived labels.
export function missingLabels(plan, catalog) {
  const additions = plan.actions.flatMap(({ changes }) => changes.flatMap(({ add }) => add ?? []));
  return [...new Set(additions.filter((label) => !hasLabel(catalog.labels, label)))].sort();
}

function report(plan) {
  write(plan.actions.length === 0 ? "  no changes planned" : plan.actions.map(formatAction).join("\n"));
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
    // A disabled issue type would block the next apply. Report it before committing.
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
  const missing = missingLabels(plan, catalog);
  if (missing.length) {
    const message = "Create these repository labels before --apply: " + missing.join(", ");
    if (apply) throw new Error(message);
    write(message);
  }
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
  write(`\nVerified: a fresh read of GitHub shows no further planned changes${after.notes.length > 0 ? `, apart from the ${after.notes.length} notes above` : ""}.`);
}

if (invokedAs("scripts/issue-fields.mjs")) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`issue-fields: ${error.message}\n`);
    process.exit(1);
  }
}
