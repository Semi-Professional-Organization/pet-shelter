import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { CONFIG_PATH, formatConfig, gaps, planFields, pull, validateConfig, validateShape } from "../../scripts/lib/issueFields.mjs";
import { issueTier } from "../../scripts/ops/work-tier.mjs";
import { applyAction, missingLabels, readCatalog, readIssues } from "../../scripts/issue-fields.mjs";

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
const entry = { type: "Bug", priority: "High", effort: "S", labels: ["area/db"] };
const issue = (over = {}) => ({ id: "I_1", number: 1, title: "One", subIssueCount: 0, ...entry, labels: [...entry.labels, "tier:T2", "ledger"], ...over });

describe("planFields", () => {
  it("recognizes tier labels regardless of their catalog or issue casing", () => {
    const config = { issues: { 1: entry } };
    const present = issue({ labels: ["area/db", "tier:t2"] });
    expect(planFields(config, [present]).actions).toEqual([]);
    const plan = planFields(config, [issue({ labels: ["area/db"] })]);
    expect(missingLabels(plan, { labels: ["Tier:t2"] })).toEqual([]);
  });

  it("isolates unsupported field values without blocking other issues", () => {
    const plan = planFields({ issues: { 1: { ...entry, effort: undefined }, 2: entry } },
      [issue({ type: "Task", effort: "XL", labels: ["tier:T2", "security"] }), issue({ number: 2, labels: ["area/db"] })]);
    expect(plan.actions.map(({ number }: { number: number }) => number)).toEqual([1, 2]);
    expect(plan.actions[0].changes).toEqual([
      { field: "type", from: "Task", to: "Bug" },
      { field: "labels", add: ["area/db"], remove: ["tier:T2"] },
    ]);
    expect(plan.notes).toContainEqual(expect.stringMatching(/#1.*untiered.*XL/));
  });

  it("classifies retained effort without assigning effort to a parent", () => {
    const plan = planFields({ issues: { 1: { ...entry, effort: undefined } } },
      [issue({ subIssueCount: 2, effort: "M", labels: ["area/db"] })]);
    expect(plan.actions[0].changes).toEqual([{ field: "labels", add: ["tier:T3"], remove: [] }]);
  });

  it("plans nothing for an issue that matches, whatever order its labels are in", () => {
    const plan = planFields({ issues: { 1: entry } }, [issue({ labels: ["ledger", "tier:T2", "area/db"] })]);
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
          { field: "labels", add: ["area/db", "tier:T2"], remove: ["model/opus"] },
        ],
      },
    ]);
  });

  it("clears a value only where the file says null, and notes one it leaves out", () => {
    expect(planFields({ issues: { 1: { ...entry, effort: null } } }, [issue()]).actions[0].changes).toEqual([{ field: "effort", from: "S", to: null }, { field: "labels", add: [], remove: ["tier:T2"] }]);
    const left = planFields({ issues: { 1: { ...entry, effort: undefined } } }, [issue()]);
    expect(left.actions).toEqual([]);
    expect(left.notes).toEqual([expect.stringContaining('has effort "S" on GitHub'), expect.stringContaining("#1 lacks an effort")]);
  });

  it("takes nothing away for an entry that is not finished", () => {
    const pulled = { labels: [] };
    expect(planFields({ issues: { 1: pulled } }, [issue()]).actions).toEqual([]);
    const partial = planFields({ issues: { 1: { labels: ["area/ui"] } } }, [issue()]);
    expect(partial.actions[0].changes).toEqual([{ field: "labels", add: ["area/ui"], remove: [] }]);
  });

  it("replaces legacy and stale tiers without touching unrelated labels", () => {
    const current = issue({ labels: ["area/db", "model/fable", "tier:T1", "security", "ledger"] });
    const plan = planFields({ issues: { 1: entry } }, [current]);
    expect(missingLabels(plan, catalog)).toEqual(["tier:T2"]);
    expect(missingLabels(plan, { labels: ["tier:T2"] })).toEqual([]);
    expect(plan.actions[0].changes).toEqual([{ field: "labels", add: ["tier:T2"], remove: ["model/fable", "tier:T1"] }]);
  });

  it("removes stale assignments even when the issue lacks effort", () => {
    const incomplete = { ...entry, effort: undefined };
    const current = issue({ effort: undefined, labels: ["area/db", "tier:T3", "model/opus", "security"] });
    expect(planFields({ issues: { 1: incomplete } }, [current]).actions[0].changes)
      .toEqual([{ field: "labels", add: [], remove: ["model/opus", "tier:T3"] }]);
  });

  it("uses the planned effort and converges after one label swap", () => {
    const config = { issues: { 1: { ...entry, effort: "M" } } };
    const [{ changes }] = planFields(config, [issue()]).actions;
    expect(changes).toContainEqual({ field: "labels", add: ["tier:T3"], remove: ["tier:T2"] });
    const updated = issue({ effort: "M", labels: ["area/db", "ledger", "tier:T3"] });
    expect(planFields(config, [updated]).actions).toEqual([]);
  });

  it("uses T4 only for a tracking Task with children and no priority or effort", () => {
    const tracker = { type: "Task", labels: ["Tracking"] };
    const current = issue({ ...tracker, subIssueCount: 2, priority: undefined, effort: undefined });
    expect(issueTier(current).tier).toBe("T4");
    expect(planFields({ issues: { 1: tracker } }, [current]).actions[0].changes)
      .toEqual([{ field: "labels", add: ["tier:T4"], remove: [] }]);
    expect(planFields({ issues: { 1: tracker } }, [{ ...current, subIssueCount: 0 }]).actions).toEqual([]);
  });

  it("does not put an effort or a tier back on an issue that has been split up", () => {
    const split = issue({ subIssueCount: 2, effort: undefined, labels: ["ledger"] });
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
  it("asks for a type, a priority, an effort and an area", () => {
    expect(gaps({ labels: [] }, { subIssueCount: 0 })).toHaveLength(4);
    expect(gaps(entry, { subIssueCount: 0 })).toEqual([]);
  });

  it("asks an issue with sub-issues for no effort", () => {
    expect(gaps({ type: "Bug", priority: "High", labels: ["area/db"] }, { subIssueCount: 2 })).toEqual([]);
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
  it("refuses manual model or tier assignments", () => {
    expect(() => validateConfig({ issues: { 1: { ...entry, labels: ["model/opus"] } } }, catalog)).toThrow("derived");
    expect(() => validateConfig({ issues: { 1: { ...entry, labels: ["tier:T3"] } } }, catalog)).toThrow("derived");
  });
});

describe("validateShape", () => {
  it("refuses what a pull would drop or trip over, without needing GitHub's lists", () => {
    expect(() => validateShape({ issues: { 57: { Priority: "High", labels: [] }, 58: { type: "Bug" } } })).toThrow(/#57: unknown field "Priority"[\s\S]*#58: needs a "labels" list/);
    expect(() => validateShape({ issues: { 57: { effort: null, labels: ["anything"] } } })).not.toThrow();
  });
});

describe("pull", () => {
  it("migrates existing assignments and preserves pending clears on plain pull", () => {
    const pending = { ...entry, priority: null, labels: ["model/opus", "tier:T3", "security"] };
    expect(pull({ issues: { 1: pending } }, [issue()]).issues[1])
      .toEqual({ ...pending, labels: ["security"] });
  });

  it("adds new issues, drops closed ones, and keeps an edit that is not applied yet", () => {
    const edited = { ...entry, priority: "Low" };
    const next = pull({ issues: { 1: edited, 9: entry } }, [issue(), issue({ number: 2, id: "I_2" })]);
    expect(next.issues).toEqual({ 1: edited, 2: entry });
  });

  it("drops both old and new assignments on pull", () => {
    const current = issue({ labels: ["ledger", "area/db", "model/fable", "tier:T4"] });
    expect(pull({ issues: {} }, [current]).issues[1]).toEqual(entry);
  });

  it("takes GitHub's values without persisting derived labels", () => {
    expect(pull({ issues: { 1: { ...entry, priority: "Low" } } }, [issue()], [1]).issues).toEqual({ 1: entry });
  });
});

describe("applyAction", () => {
  it("does not publish a tier when setting its effort fails", () => {
    const [action] = planFields({ issues: { 1: entry } }, [issue({ effort: undefined, labels: ["area/db"] })]).actions;
    // Test double for a rejected GitHub field update.
    const send = vi.fn().mockReturnValue({ errors: [{ message: "rejected" }] });
    expect(() => applyAction(send, "o/r", action, catalog)).toThrow("rejected");
    expect(send.mock.calls.map(([, path]) => path)).toEqual(["graphql"]);
  });

  it("adds and removes only the planned labels, and sends field values as option ids", () => {
    const send = vi.fn().mockReturnValue({ data: {} });
    const from = issue({ type: "Task", priority: "Low", labels: ["ledger", "good first issue", "model/opus"] });
    const [action] = planFields({ issues: { 1: { ...entry, effort: null } } }, [from]).actions;
    applyAction(send, "o/r", action, catalog);
    expect(send.mock.calls).toEqual([
      ["PATCH", "repos/o/r/issues/1", { type: "Bug" }],
      [
        "POST",
        "graphql",
        expect.objectContaining({
          variables: { issueId: "I_1", issueFields: [{ fieldId: "F_priority", singleSelectOptionId: "O_high" }, { fieldId: "F_effort", delete: true }] },
        }),
      ],
      ["POST", "repos/o/r/issues/1/labels", { labels: ["area/db"] }],
      ["DELETE", "repos/o/r/issues/1/labels/model%2Fopus"],
    ]);
  });

  it("takes a label someone else already removed as done, and stops on any other refusal", () => {
    const [action] = planFields({ issues: { 1: entry } }, [issue({ labels: ["area/db", "area/ui", "tier:T2", "model/opus"] })]).actions;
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
    expect(issues[0]).toMatchObject({ type: undefined, priority: "Low", effort: undefined, labels: ["area/db"], subIssueCount: 2 });
  });

  it("refuses a partial answer rather than planning from it", () => {
    expect(() => readIssues(() => ({ ...page([node], null), errors: [{ message: "hidden" }] }), { owner: "o", name: "r" })).toThrow("GitHub: hidden");
  });

  it("offers only enabled types, and fails when a field is missing", () => {
    const answer = (fields: unknown[]) => () => ({
      data: {
        repository: { labels: { totalCount: 1, pageInfo: { hasNextPage: false, endCursor: "c1" }, nodes: [{ name: "area/db" }] } },
        organization: { issueTypes: { nodes: [{ name: "Bug", isEnabled: true }, { name: "Old", isEnabled: false }] }, issueFields: { nodes: fields } },
      },
    });
    expect(readCatalog(answer([{}, catalog.fields.priority, catalog.fields.effort]), { owner: "o", name: "r" })).toMatchObject({ types: ["Bug"], effort: ["S", "M"] });
    expect(() => readCatalog(answer([catalog.fields.priority]), { owner: "o", name: "r" })).toThrow('named "Effort"');
  });
});

describe("readCatalog's labels", () => {
  const organization = { issueTypes: { nodes: [{ name: "Bug", isEnabled: true }] }, issueFields: { nodes: [catalog.fields.priority, catalog.fields.effort] } };
  const names = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ name: `label-${from + i}` }));
  /** GitHub holding `total` labels and answering `pages`, the last of which says there are no more. */
  const github = (total: number, pages: { name: string }[][]) =>
    vi.fn((_query: string, { after }: { after?: string }) => {
      const at = after ? Number(after) : 0;
      const labels = { totalCount: total, pageInfo: { hasNextPage: at + 1 < pages.length, endCursor: String(at + 1) }, nodes: pages[at] };
      return { data: { repository: { labels }, ...(after ? {} : { organization }) } };
    });

  it("finds a label on the second page, so a plan that adds it is not refused", () => {
    const ask = github(101, [names(0, 100), [{ name: "tier:T2" }]]);
    const read = readCatalog(ask, { owner: "o", name: "r" });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(read.labels).toHaveLength(101);
    expect(read.types).toEqual(["Bug"]);
    const plan = planFields({ issues: { 1: entry } }, [issue({ labels: ["area/db"] })]);
    expect(missingLabels(plan, read)).toEqual([]);
  });

  it("refuses a read that ends short of the count, before anything is planned from it", () => {
    expect(() => readCatalog(github(101, [names(0, 100)]), { owner: "o", name: "r" })).toThrow("read 100 of 101 labels");
    expect(() => readCatalog(github(250, [names(0, 100), names(100, 100)]), { owner: "o", name: "r" })).toThrow("read 200 of 250 labels");
  });
});

describe("the shipped file", () => {
  it("keeps group parents outside field sync and stores no derived assignments", () => {
    const { issues } = JSON.parse(readFileSync(resolve(ROOT, CONFIG_PATH), "utf8"));
    const { groups } = JSON.parse(readFileSync(resolve(ROOT, ".github/issue-groups.json"), "utf8"));
    for (const { parent } of groups) expect(issues[parent]).toBeUndefined();
    for (const { labels } of Object.values(issues) as { labels: string[] }[])
      expect(labels.some((label) => /^(model[/:]|tier:)/i.test(label))).toBe(false);
  });

  it("marks tier files so legacy clients reject them and refuses unknown versions", () => {
    const file = JSON.parse(readFileSync(resolve(ROOT, CONFIG_PATH), "utf8"));
    expect(file.version).toBe(2);
    expect(JSON.parse(formatConfig(pull({ issues: {} }, [issue()]))).version).toBe(2);
    expect(() => validateShape({ ...file, version: 3 })).toThrow("version");
  });

  it("is in the layout --pull writes", () => {
    const text = readFileSync(resolve(ROOT, CONFIG_PATH), "utf8").replace(/\r\n/g, "\n");
    expect(formatConfig(JSON.parse(text))).toBe(text);
  });
});
