/**
 * The pure half of `scripts/issue-fields.mjs`: read the file, compare it with what GitHub holds, and
 * say what to change. Nothing here talks to GitHub.
 */

import { issueTier } from "../ops/work-tier.mjs";
import { hasGroupLabel } from "./issueGroups/plan.mjs";

export const CONFIG_PATH = ".github/issue-fields.json";

/** Labels other scripts own: `ledger-issues.mjs` and `issue-groups.mjs`. Never read, added or removed here. */
const FOREIGN = new Set(["ledger", "group"]);
export const isForeign = (label) => FOREIGN.has(label.toLowerCase());

/** The organization's issue fields this script sets, by the name the file uses for each. */
export const FIELDS = { priority: "Priority", effort: "Effort" };
const lower = (label) => label.toLowerCase();
export const hasLabel = (labels, name) => labels.some((label) => lower(label) === lower(name));
const assignment = (label) => /^(model[/:]|tier:)/i.test(label);
const VALUES = ["type", ...Object.keys(FIELDS)];
const KEYS = [...VALUES, "labels"];

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (labels) => [...labels].sort(byName);

/** What an issue holds, as the file states it: foreign labels left out, unset values left out. */
export function entryOf(issue) {
  const entry = {};
  for (const key of VALUES) if (issue[key]) entry[key] = issue[key];
  entry.labels = sorted(issue.labels.filter((label) => !isForeign(label) && !assignment(label)));
  return entry;
}

const refuse = (errors) => {
  if (errors.length > 0) throw new Error(`${CONFIG_PATH} is invalid:\n  ${errors.join("\n  ")}`);
};

function shapeErrors(config) {
  const issues = config?.issues;
  if (!issues || typeof issues !== "object" || Array.isArray(issues)) return ['needs an "issues" object'];
  const errors = Object.keys(config).filter((key) => !["$comment", "version", "issues"].includes(key)).map((key) => `unknown field "${key}"`);
  if (config.version !== undefined && config.version !== 2) errors.push("unsupported issue-fields version");
  for (const [number, entry] of Object.entries(issues)) {
    const where = `#${number}`;
    if (!/^[1-9]\d*$/.test(number)) errors.push(`${where} is not an issue number`);
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`${where}: needs an object`);
      continue;
    }
    for (const key of Object.keys(entry)) if (!KEYS.includes(key)) errors.push(`${where}: unknown field "${key}"`);
    if (!Array.isArray(entry.labels)) errors.push(`${where}: needs a "labels" list`);
    else for (const label of entry.labels) if (typeof label !== "string") errors.push(`${where}: label ${JSON.stringify(label)} is not text`);
  }
  return errors;
}

/**
 * Refuses a file `--pull` could not rewrite without losing something: a mistyped field would be
 * dropped from it silently. Values are not checked, so a pull still works after a label is renamed.
 */
export function validateShape(config) {
  refuse(shapeErrors(config));
  return config;
}

/**
 * Refuses a file that cannot be applied as written, naming every problem at once. `catalog` is what
 * GitHub offers: `{ types, priority, effort, labels }`, each a list of names. Labels ignore case.
 */
export function validateConfig(config, catalog) {
  const errors = shapeErrors(config);
  const offered = { type: catalog.types, priority: catalog.priority, effort: catalog.effort };
  for (const [number, entry] of Object.entries(config?.issues ?? {})) {
    const where = `#${number}`;
    for (const [key, values] of Object.entries(offered)) {
      const value = entry?.[key] ?? null;
      if (value !== null && !values.includes(value)) errors.push(`${where}: ${key} ${JSON.stringify(value)} is not one of ${values.join(", ")}`);
    }
    if (!Array.isArray(entry?.labels)) continue;
    const labels = entry.labels.filter((label) => typeof label === "string");
    for (const label of labels) {
      if (assignment(label)) errors.push(`${where}: "${label}" is derived, not a configured label`);
      else if (isForeign(label)) errors.push(`${where}: label "${label}" belongs to another script`);
      else if (!hasLabel(catalog.labels, label)) errors.push(`${where}: label "${label}" does not exist`);
    }
    if (new Set(labels.map(lower)).size !== labels.length) errors.push(`${where}: a label is listed twice`);
  }
  refuse(errors);
  return config;
}

/** The grouping policy leaves effort on children. Tiers are calculated separately. */
export function gaps(entry, { subIssueCount }) {
  const missing = [];
  if (!entry.type) missing.push("a type");
  if (!entry.priority) missing.push("a priority");
  if (!entry.labels.some((label) => lower(label).startsWith("area/"))) missing.push("an area/ label");
  if (subIssueCount > 0) return missing;
  if (!entry.effort) missing.push("an effort");
  return missing;
}

/**
 * Compares the file with GitHub's open issues. Group parents are the grouping script's, and skipped.
 *
 * Nothing is taken away by omission: a value the file leaves out is left as GitHub has it, `null`
 * clears it. Configured labels are additive. Only derived assignments can be removed.
 */
export function planFields(config, issues) {
  const managed = issues.filter((issue) => !hasGroupLabel(issue.labels));
  const byNumber = new Map(managed.map((issue) => [issue.number, issue]));
  const actions = [];
  const notes = [];
  for (const [key, want] of Object.entries(config.issues)) {
    const issue = byNumber.get(Number(key));
    if (!issue) {
      notes.push(`#${key} is not an open issue this script manages; --pull drops it from the file.`);
      continue;
    }
    const missing = gaps(want, issue);
    if (issue.subIssueCount > 0 && want.effort) {
      notes.push(`#${key} has sub-issues, so its effort belongs on them and is not set here.`);
    }
    const have = entryOf(issue);
    const changes = [];
    for (const field of VALUES) {
      const to = want[field];
      const from = have[field] ?? null;
      if (to === undefined) {
        if (from !== null) notes.push(`#${key} has ${field} "${from}" on GitHub, which the file does not state; --pull ${key} takes it, null clears it.`);
      } else if (field === "effort" && to !== null && issue.subIssueCount > 0) continue;
      else if (to !== from) changes.push({ field, from, to });
    }
    // Use the fields that will actually remain after this plan, including omitted values.
    const labels = [...have.labels, ...want.labels];
    const facts = { ...have, labels, subIssueCount: issue.subIssueCount };
    for (const { field, to } of changes) facts[field] = to;
    let tier = null;
    try {
      const result = issueTier(facts);
      tier = result.tier;
      if (missing.length && !(result.rule === 0 && tier)) notes.push(`#${key} lacks ${missing.join(", ")}.`);
    } catch (error) {
      // A new organization option may not yet have a work-tier rule.
      const fields = VALUES.map((field) => field + "=" + (facts[field] ?? "unset"));
      notes.push(`#${key} untiered (${fields.join(", ")}): ${error.message}`);
    }
    const target = tier && "tier:" + tier;
    if (target) labels.push(target);
    const add = sorted(labels.filter((label) => !hasLabel(issue.labels, label)));
    const remove = sorted(issue.labels.filter((label) => assignment(label) && lower(label) !== target?.toLowerCase()));
    if (add.length + remove.length > 0) changes.push({ field: "labels", add, remove });
    if (changes.length > 0) actions.push({ number: issue.number, id: issue.id, changes });
  }
  actions.sort((a, b) => a.number - b.number);
  const unlisted = managed.filter((issue) => !Object.hasOwn(config.issues, String(issue.number))).sort((a, b) => a.number - b.number);
  return { actions, notes, unlisted };
}

export const formatAction = ({ number, changes }) =>
  `  #${number}  ${changes
    .map((change) =>
      change.field === "labels"
        ? [...change.add.map((label) => `+${label}`), ...change.remove.map((label) => `-${label}`)].join(" ")
        : `${change.field}: ${change.from ?? "none"} -> ${change.to ?? "none"}`,
    )
    .join(", ")}`;

/**
 * The file with every open issue in it and no closed ones. An issue the file already lists keeps its
 * entry, so a pull never undoes an edit that is not applied yet; `take` names the ones to overwrite
 * with what GitHub holds.
 */
export function pull(config, issues, take = []) {
  const managed = issues.filter((issue) => !hasGroupLabel(issue.labels)).sort((a, b) => a.number - b.number);
  const entries = managed.map((issue) => {
    const pending = config.issues[issue.number];
    if (!pending || take.includes(issue.number)) return [issue.number, entryOf(issue)];
    return [issue.number, { ...pending, labels: pending.labels.filter((label) => !assignment(label)) }];
  });
  return { ...config, version: 2, issues: Object.fromEntries(entries) };
}

/** The file in its one layout: one issue a line, so a change to one reads as one line. */
export function formatConfig(config) {
  const rows = Object.entries(config.issues).map(([number, entry]) => {
    const parts = KEYS.filter((key) => entry[key] !== undefined).map((key) =>
      key === "labels" ? `"labels": [${sorted(entry.labels).map((label) => JSON.stringify(label)).join(", ")}]` : `"${key}": ${JSON.stringify(entry[key])}`,
    );
    return `    "${number}": { ${parts.join(", ")} }`;
  });
  const comment = config.$comment === undefined ? "" : `  "$comment": ${JSON.stringify(config.$comment)},\n`;
  return `{\n${comment}  "version": 2,\n  "issues": {\n${rows.join(",\n")}\n  }\n}\n`;
}
