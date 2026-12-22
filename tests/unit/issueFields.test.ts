import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { CONFIG_PATH, formatConfig, gaps, planFields, pull, validateConfig, validateShape } from "../../scripts/lib/issueFields.mjs";
import { applyAction, readCatalog, readIssues } from "../../scripts/issue-fields.mjs";

/** Tests for `scripts/issue-fields.mjs`. Nothing here reaches GitHub. */

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

const catalog = {
  types: ["Task", "Bug"],
  priority: ["High", "Low"],
  effort: ["S", "M"],
  labels: ["area/db", "area/ui", "model/opus", "model/fable", "security", "ledger", "group"],
  fields: {
    priority: { id: "F_priority", name: "Priority", options: [{ id: "O_high", name: "High" }, { id: "O_low", name: "Low" }] },
    effort: { id: "F_effort", name: "Effort", options: [{ id: "O_s", name: "S" }, { id: "O_m", name: "M" }] },
  },
};
const entry = { type: "Bug", priority: "High", effort: "S", labels: ["area/db", "model/opus"] };
const issue = (over = {}) => ({ id: "I_1", number: 1, title: "One", hasChildren: false, ...entry, labels: [...entry.labels, "ledger"], ...over });

describe("planFields", () => {
  it("plans nothing for an issue that matches, whatever order its labels are in", () => {
    const plan = planFields({ issues: { 1: entry } }, [issue({ labels: ["ledger", "model/opus", "area/db"] })]);
    expect(plan).toEqual({ actions: [], notes: [], unlisted: [] });
  });

  it("plans each difference, and never the labels other scripts own", () => {
    const plan = planFields({ issues: { 1: entry } }, [issue({ type: undefined, effort: "M", labels: ["ledger", "area/ui", "model/opus"] })]);
    expect(plan.actions).toEqual([
      {
        number: 1,
        id: "I_1",
        changes: [
          { field: "type", from: null, to: "Bug" },
          { field: "effort", from: "M", to: "S" },
          { field: "labels", add: ["area/db"], remove: ["area/ui"] },
        ],
      },
    ]);
  });

  it("clears a value only where the file says null, and notes one it leaves out", () => {
    expect(planFields({ issues: { 1: { ...entry, effort: null } } }, [issue()]).actions[0].changes).toEqual([{ field: "effort", from: "S", to: null }]);
    const left = planFields({ issues: { 1: { ...entry, effort: undefined } } }, [issue()]);
    expect(left.actions).toEqual([]);
    expect(left.notes).toEqual([expect.stringContaining("#1 lacks an effort"), expect.stringContaining('has effort "S" on GitHub')]);
  });

  it("takes nothing away for an entry that is not finished", () => {
    const pulled = { labels: [] };
    expect(planFields({ issues: { 1: pulled } }, [issue()]).actions).toEqual([]);
    const partial = planFields({ issues: { 1: { labels: ["area/ui"] } } }, [issue()]);
    expect(partial.actions[0].changes).toEqual([{ field: "labels", add: ["area/ui"], remove: [] }]);
    expect(partial.notes).toContainEqual(expect.stringContaining("#1 keeps area/db, model/opus"));
  });

  it("does not add a second model beside one an unfinished entry has to keep", () => {
    const plan = planFields({ issues: { 1: { ...entry, effort: null, labels: ["area/db", "model/fable"] } } }, [issue({ effort: undefined })]);
    expect(plan.actions).toEqual([]);
    expect(plan.notes).toContainEqual(expect.stringContaining("#1 keeps model/opus"));
    expect(plan.notes).toContainEqual(expect.stringContaining("#1 does not get model/fable"));
  });

  it("notes an issue with sub-issues that still carries an effort or a model", () => {
    expect(planFields({ issues: { 1: entry } }, [issue({ hasChildren: true })]).notes).toEqual([expect.stringContaining("#1 has sub-issues")]);
  });

  it("does not put an effort or a model back on an issue that has been split up", () => {
    const split = issue({ hasChildren: true, effort: undefined, labels: ["ledger"] });
    expect(planFields({ issues: { 1: entry } }, [split]).actions).toEqual([
      expect.objectContaining({ changes: [{ field: "labels", add: ["area/db"], remove: [] }] }),
    ]);
  });

  it("skips group parents, reports open issues the file lacks, and notes closed ones it lists", () => {
    const plan = planFields({ issues: { 9: entry } }, [issue(), issue({ number: 2, labels: ["Group"] })]);
    expect(plan.actions).toEqual([]);
    expect(plan.unlisted.map((i: { number: number }) => i.number)).toEqual([1]);
    expect(plan.notes).toEqual([expect.stringContaining("#9 is not an open issue")]);
  });
});

describe("gaps", () => {
  it("asks for a type, a priority, an effort, an area and exactly one model", () => {
    expect(gaps({ labels: [] }, { hasChildren: false })).toHaveLength(5);
    expect(gaps({ ...entry, labels: ["area/db", "model/opus", "model/fable"] }, { hasChildren: false })).toEqual(["exactly one model/ label"]);
    expect(gaps(entry, { hasChildren: false })).toEqual([]);
  });

  it("asks an issue with sub-issues for no effort or model", () => {
    expect(gaps({ type: "Bug", priority: "High", labels: ["area/db"] }, { hasChildren: true })).toEqual([]);
  });
});

describe("validateConfig", () => {
  it("names every problem at once", () => {
    const bad = { issues: { 1: { type: "bug", labels: ["nope", "ledger", "area/db", "area/db"] }, x: { labels: [], colour: "red" } } };
    expect(() => validateConfig(bad, catalog)).toThrow(
      /#x is not an issue number[\s\S]*unknown field "colour"[\s\S]*type "bug"[\s\S]*"nope" does not exist[\s\S]*"ledger" belongs to another script[\s\S]*listed twice/,
    );
  });
});

describe("validateConfig on models", () => {
  it("refuses two model labels on one issue", () => {
    expect(() => validateConfig({ issues: { 1: { ...entry, labels: ["model/opus", "model/fable"] } } }, catalog)).toThrow("more than one model/ label");
  });
});

describe("validateShape", () => {
  it("refuses what a pull would drop or trip over, without needing GitHub's lists", () => {
    expect(() => validateShape({ issues: { 57: { Priority: "High", labels: [] }, 58: { type: "Bug" } } })).toThrow(/#57: unknown field "Priority"[\s\S]*#58: needs a "labels" list/);
    expect(() => validateShape({ issues: { 57: { effort: null, labels: ["anything"] } } })).not.toThrow();
  });
});

describe("pull", () => {
  it("adds new issues, drops closed ones, and keeps an edit that is not applied yet", () => {
    const edited = { ...entry, priority: "Low" };
    const next = pull({ issues: { 1: edited, 9: entry } }, [issue(), issue({ number: 2, id: "I_2" })]);
    expect(next.issues).toEqual({ 1: edited, 2: entry });
  });

  it("takes GitHub's values for the issues it is told to", () => {
    expect(pull({ issues: { 1: { ...entry, priority: "Low" } } }, [issue()], [1]).issues).toEqual({ 1: entry });
  });
});

describe("applyAction", () => {
  it("adds and removes only the planned labels, and sends field values as option ids", () => {
    const send = vi.fn().mockReturnValue({ data: {} });
    const from = issue({ type: "Task", priority: "Low", labels: ["ledger", "good first issue", "model/opus"] });
    const [action] = planFields({ issues: { 1: { ...entry, effort: null } } }, [from]).actions;
    // An entry with a gap removes nothing, so plan the removal by hand.
    Object.assign(action.changes.find((change: { field: string }) => change.field === "labels") ?? {}, { remove: ["good first issue"] });
    applyAction(send, "o/r", action, catalog);
    expect(send.mock.calls).toEqual([
      ["PATCH", "repos/o/r/issues/1", { type: "Bug" }],
      ["POST", "repos/o/r/issues/1/labels", { labels: ["area/db"] }],
      ["DELETE", "repos/o/r/issues/1/labels/good%20first%20issue"],
      [
        "POST",
        "graphql",
        expect.objectContaining({
          variables: { issueId: "I_1", issueFields: [{ fieldId: "F_priority", singleSelectOptionId: "O_high" }, { fieldId: "F_effort", delete: true }] },
        }),
      ],
    ]);
  });

  it("takes a label someone else already removed as done, and stops on any other refusal", () => {
    const [action] = planFields({ issues: { 1: entry } }, [issue({ labels: ["area/db", "area/ui", "model/opus"] })]).actions;
    const refuse = (message: string) => () => {
      throw new Error(message);
    };
    expect(() => applyAction(refuse("gh api failed\ngh: Label does not exist (HTTP 404)"), "o/r", action, catalog)).not.toThrow();
    expect(() => applyAction(refuse("gh: Forbidden (HTTP 403)"), "o/r", action, catalog)).toThrow("403");
  });

  it("stops when GitHub answers a field write with an error", () => {
    const from = issue({ priority: "Low" });
    const [action] = planFields({ issues: { 1: entry } }, [from]).actions;
    expect(() => applyAction(() => ({ errors: [{ message: "no" }] }), "o/r", action, catalog)).toThrow("GitHub: no");
  });
});

describe("the readers", () => {
  const node = {
    id: "I_1",
    number: 1,
    title: "One",
    issueType: null,
    subIssuesSummary: { total: 2 },
    labels: { nodes: [{ name: "area/db" }] },
    issueFieldValues: { nodes: [{}, { name: "Low", field: { name: "Priority" } }] },
  };
  const page = (nodes: unknown[], endCursor: string | null) => ({
    data: { repository: { viewerPermission: "ADMIN", issues: { nodes, pageInfo: { hasNextPage: endCursor !== null, endCursor } } } },
  });

  it("reads every page, and an unset value as unset", () => {
    const ask = vi.fn((_query: string, { after }: { after: string | null }) => (after ? page([{ ...node, number: 2 }], null) : page([node], "c1")));
    const { issues, permission } = readIssues(ask, { owner: "o", name: "r" });
    expect(permission).toBe("ADMIN");
    expect(issues.map((i: { number: number }) => i.number)).toEqual([1, 2]);
    expect(issues[0]).toMatchObject({ type: undefined, priority: "Low", effort: undefined, labels: ["area/db"], hasChildren: true });
  });

  it("refuses a partial answer rather than planning from it", () => {
    expect(() => readIssues(() => ({ ...page([node], null), errors: [{ message: "hidden" }] }), { owner: "o", name: "r" })).toThrow("GitHub: hidden");
  });

  it("offers only enabled types, and fails when a field is missing", () => {
    const answer = (fields: unknown[]) => () => ({
      data: {
        repository: { labels: { totalCount: 1, nodes: [{ name: "area/db" }] } },
        organization: { issueTypes: { nodes: [{ name: "Bug", isEnabled: true }, { name: "Old", isEnabled: false }] }, issueFields: { nodes: fields } },
      },
    });
    expect(readCatalog(answer([{}, catalog.fields.priority, catalog.fields.effort]), { owner: "o", name: "r" })).toMatchObject({ types: ["Bug"], effort: ["S", "M"] });
    expect(() => readCatalog(answer([catalog.fields.priority]), { owner: "o", name: "r" })).toThrow('named "Effort"');
  });
});

describe("the shipped file", () => {
  it("is in the layout --pull writes", () => {
    const text = readFileSync(resolve(ROOT, CONFIG_PATH), "utf8").replace(/\r\n/g, "\n");
    expect(formatConfig(JSON.parse(text))).toBe(text);
  });
});
