import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { CONFIG_PATH, formatConfig, gaps, planFields, pull, validateConfig } from "../../scripts/lib/issueFields.mjs";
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

  it("clears a value the file leaves out", () => {
    const rest = { ...entry, effort: undefined };
    expect(planFields({ issues: { 1: rest } }, [issue()]).actions[0].changes).toEqual([{ field: "effort", from: "S", to: null }]);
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
      /type "bug"[\s\S]*"nope" does not exist[\s\S]*"ledger" belongs to another script[\s\S]*listed twice[\s\S]*#x is not an issue number[\s\S]*unknown field "colour"/,
    );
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
  it("sends the whole label list back with other scripts' labels in it, and field values as option ids", () => {
    const send = vi.fn().mockReturnValue({ data: {} });
    const from = issue({ type: "Task", priority: "Low", labels: ["ledger", "area/ui", "model/opus"] });
    const [action] = planFields({ issues: { 1: { ...entry, effort: undefined } } }, [from]).actions;
    applyAction(send, "o/r", action, from, catalog);
    expect(send.mock.calls[0]).toEqual(["PATCH", "repos/o/r/issues/1", { type: "Bug", labels: ["ledger", "model/opus", "area/db"] }]);
    expect(send.mock.calls[1]).toEqual([
      "POST",
      "graphql",
      expect.objectContaining({
        variables: { issueId: "I_1", issueFields: [{ fieldId: "F_priority", singleSelectOptionId: "O_high" }, { fieldId: "F_effort", delete: true }] },
      }),
    ]);
  });

  it("stops when GitHub answers a field write with an error", () => {
    const from = issue({ priority: "Low" });
    const [action] = planFields({ issues: { 1: entry } }, [from]).actions;
    expect(() => applyAction(() => ({ errors: [{ message: "no" }] }), "o/r", action, from, catalog)).toThrow("GitHub: no");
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
