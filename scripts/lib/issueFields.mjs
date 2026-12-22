/**
 * The pure half of `scripts/issue-fields.mjs`: read the file, compare it with what GitHub holds, and
 * say what to change. Nothing here talks to GitHub.
 */

import { hasGroupLabel } from "./issueGroups/plan.mjs";

export const CONFIG_PATH = ".github/issue-fields.json";

/** Labels other scripts own: `ledger-issues.mjs` and `issue-groups.mjs`. Never read, added or removed here. */
const FOREIGN = new Set(["ledger", "group"]);
export const isForeign = (label) => FOREIGN.has(label.toLowerCase());

/** The organization's issue fields this script sets, by the name the file uses for each. */
export const FIELDS = { priority: "Priority", effort: "Effort" };
const VALUES = ["type", ...Object.keys(FIELDS)];
const KEYS = [...VALUES, "labels"];

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (labels) => [...labels].sort(byName);

/** What an issue holds, as the file states it: foreign labels left out, unset values left out. */
export function entryOf(issue) {
  const entry = {};
  for (const key of VALUES) if (issue[key]) entry[key] = issue[key];
  entry.labels = sorted(issue.labels.filter((label) => !isForeign(label)));
  return entry;
}

const refuse = (errors) => {
  if (errors.length > 0) throw new Error(`${CONFIG_PATH} is invalid:\n  ${errors.join("\n  ")}`);
};

function shapeErrors(config) {
  const issues = config?.issues;
  if (!issues || typeof issues !== "object" || Array.isArray(issues)) return ['needs an "issues" object'];
  const errors = Object.keys(config).filter((key) => !["$comment", "issues"].includes(key)).map((key) => `unknown field "${key}"`);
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
 * GitHub offers: `{ types, priority, effort, labels }`, each a list of names, matched exactly.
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
      if (isForeign(label)) errors.push(`${where}: label "${label}" belongs to another script`);
      else if (!catalog.labels.includes(label)) errors.push(`${where}: label "${label}" does not exist`);
    }
    if (labels.filter((label) => label.startsWith("model/")).length > 1) errors.push(`${where}: lists more than one model/ label`);
    if (new Set(labels).size !== labels.length) errors.push(`${where}: a label is listed twice`);
  }
  refuse(errors);
  return config;
}

/**
 * What an entry still lacks. An issue with sub-issues carries no effort or model label: its
 * sub-issues do, and counting both would count the work twice.
 */
export function gaps(entry, { hasChildren }) {
  const count = (prefix) => entry.labels.filter((label) => label.startsWith(prefix)).length;
  const missing = [];
  if (!entry.type) missing.push("a type");
  if (!entry.priority) missing.push("a priority");
  if (count("area/") === 0) missing.push("an area/ label");
  if (hasChildren) return missing;
  if (!entry.effort) missing.push("an effort");
  if (count("model/") !== 1) missing.push("exactly one model/ label");
  return missing;
}

/**
 * Compares the file with GitHub's open issues. Group parents are the grouping script's, and skipped.
 *
 * Nothing is taken away by omission: a value the file leaves out is left as GitHub has it, `null`
 * clears it, and an entry with a gap removes no labels. Otherwise the bare entry a pull writes for a
 * new issue would wipe whatever a person set on it before the next apply.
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
    const isModel = (label) => label.startsWith("model/");
    const missing = gaps(want, issue);
    if (missing.length > 0) notes.push(`#${key} lacks ${missing.join(", ")}.`);
    if (issue.hasChildren && (want.effort || want.labels.some(isModel))) {
      notes.push(`#${key} has sub-issues, so its effort and model/ label belong on them and are not set here.`);
    }
    const have = entryOf(issue);
    const changes = [];
    for (const field of VALUES) {
      const to = want[field];
      const from = have[field] ?? null;
      if (to === undefined) {
        if (from !== null) notes.push(`#${key} has ${field} "${from}" on GitHub, which the file does not state; --pull ${key} takes it, null clears it.`);
      } else if (field === "effort" && to !== null && issue.hasChildren) continue;
      else if (to !== from) changes.push({ field, from, to });
    }
    const extra = have.labels.filter((label) => !want.labels.includes(label));
    const remove = missing.length > 0 ? [] : extra;
    if (extra.length > remove.length) notes.push(`#${key} keeps ${extra.join(", ")}, which the file does not list, until its entry is complete.`);
    // One model/ label an issue: with the old one kept, a second is not added beside it.
    const modelKept = extra.some(isModel) && remove.length === 0;
    const absent = sorted(want.labels.filter((label) => !have.labels.includes(label) && !(issue.hasChildren && isModel(label))));
    const add = absent.filter((label) => !(modelKept && isModel(label)));
    if (add.length < absent.length) notes.push(`#${key} does not get ${absent.filter((label) => !add.includes(label)).join(", ")} until its entry is complete.`);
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
  const kept = (issue) => (take.includes(issue.number) ? undefined : config.issues[issue.number]);
  return { ...config, issues: Object.fromEntries(managed.map((issue) => [issue.number, kept(issue) ?? entryOf(issue)])) };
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
  return `{\n${comment}  "issues": {\n${rows.join(",\n")}\n  }\n}\n`;
}
