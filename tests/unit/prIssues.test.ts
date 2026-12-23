import { describe, it, expect } from "vitest";
import { plain, problems, readPullRequest } from "../../scripts/lib/prIssues.mjs";
import { check } from "../../scripts/check-pr-issues.mjs";

/**
 * Tests for `scripts/check-pr-issues.mjs`. Nothing here reaches GitHub; the HTML is the shape its
 * renderer gave on 2026-12-23, with the `data-*` attributes left out.
 */

const REPO = "acme/shelter";
const issue = (n: number) => `<a class="issue-link js-issue-link" href="https://github.com/acme/shelter/issues/${n}">#${n}</a>`;
const pr = (n: number) => `<a class="issue-link js-issue-link" href="https://github.com/acme/shelter/pull/${n}">#${n}</a>`;
const p = (inner: string) => `<p dir="auto">${inner}</p>`;
const read = (html: string, closing: number[] = [], title = "fix: a thing") => readPullRequest({ title, html, closing }, REPO);

describe("readPullRequest", () => {
  it("takes what GitHub will close as declared and covered", () => {
    expect(read(p(`Closes ${issue(12)}`), [12])).toEqual({ declared: true, uncovered: [] });
  });

  // The two shapes GitHub silently ignores: a list after one keyword, and a number in a table.
  it("leaves uncovered an issue GitHub will not close", () => {
    expect(read(p(`Closes ${issue(1)}, ${issue(2)}`), [1]).uncovered).toEqual([2]);
    const table = `<table><tr>\n<th>${issue(273)}</th>\n</tr></table>`;
    expect(read(table)).toEqual({ declared: false, uncovered: [273] });
  });

  it.each([
    p(`Part of ${issue(12)}`),
    p(`<strong>Part of</strong> ${issue(12)}`),
    p(`Part of: ${issue(12)}.`),
    `<ul>\n<li>part of ${issue(12)}</li>\n</ul>`,
  ])("takes %j as part of the issue", (html) => {
    expect(read(html)).toEqual({ declared: true, uncovered: [] });
  });

  it.each([
    p("No issue"),
    p("No issue, only a typo"),
    p("No issue (a typo)"),
    p("Some text.<br>\nno issue."),
    `<ul class="contains-task-list">\n<li class="task-list-item"><input type="checkbox" disabled="" checked=""> No issue</li>\n</ul>`,
  ])("takes %j as naming none", (html) => {
    expect(read(html).declared).toBe(true);
  });

  it.each([
    "",
    p("No issue was found with the form."),
    p("The form had<br>\nno issue-tracking link."),
    `<ul class="contains-task-list">\n<li class="task-list-item"><input type="checkbox" disabled=""> No issue</li>\n</ul>`,
    `<pre class="notranslate"><code class="notranslate">No issue\n</code></pre>`,
    p(`Refs ${issue(12)}`),
    p(`Counterpart of ${issue(12)}`),
  ])("does not take %j as a declaration", (html) => {
    expect(read(html).declared).toBe(false);
  });

  it("lets one `Part of` or `Refs` cover a list", () => {
    expect(read(p(`Part of ${issue(1)}, ${issue(2)} and ${issue(3)}<br>\nRefs: ${issue(4)}, and ${issue(5)}`)).uncovered).toEqual([]);
  });

  // A pull request number, or another repository's issue, is rendered as plain text.
  it.each([
    `Refs ${pr(330)}, ${issue(1)}`,
    `Part of ${issue(1)}, ${pr(330)} and ${issue(2)}`,
    `Refs <a href="https://github.com/other/repo/issues/5">other/repo#5</a>, ${issue(1)}`,
    `Refs ${issue(1)} &amp; ${issue(2)}`,
    `Refs ${issue(1)} / ${issue(2)}`,
    `Refs ${issue(1)}/${issue(2)}`,
  ])("reads on through the list %j", (inner) => {
    expect(read(p(inner)).uncovered).toEqual([]);
  });

  it("does not take a list of pull requests alone as part of an issue", () => {
    expect(read(p(`Part of ${pr(330)}`)).declared).toBe(false);
  });

  // GitHub lists nothing for another base, so the keyword is read as written, for the retarget.
  it("reads a closing keyword itself for another base, one per number", () => {
    const stacked = (html: string) => readPullRequest({ title: "fix: a thing", html, closing: [], isDefault: false }, REPO);
    expect(stacked(p(`Closes ${issue(1)}<br>\nfixes: ${issue(2)}, resolved ${issue(3)}`))).toEqual({ declared: true, uncovered: [] });
    expect(stacked(p(`Closes ${issue(1)}, ${issue(2)}`)).uncovered).toEqual([2]);
    expect(stacked(p(`Discloses ${issue(1)}`))).toEqual({ declared: false, uncovered: [1] });
    const unticked = `<ul>\n<li class="task-list-item"><input type="checkbox" disabled=""> Closes ${issue(1)}</li>\n</ul>`;
    expect(stacked(unticked)).toEqual({ declared: false, uncovered: [1] });
  });

  it("leaves a closing keyword to GitHub's list on the default branch", () => {
    expect(read(p(`Closes ${issue(1)}`))).toEqual({ declared: false, uncovered: [1] });
  });

  it("does not join a keyword to a number across code", () => {
    expect(read(p(`Refs <code class="notranslate">x</code> ${issue(1)}`)).uncovered).toEqual([1]);
  });

  it("reads a link written with its own words as a mention", () => {
    expect(read(p(`<a href="https://github.com/acme/shelter/issues/7">the bug</a>`)).uncovered).toEqual([7]);
  });

  it.each([p(pr(12)), p('<a href="https://github.com/other/repo/issues/12">other/repo#12</a>'), `<p>${"#12"}</p>`])(
    "reads no issue of this repository in %j",
    (html) => {
      expect(read(html).uncovered).toEqual([]);
    },
  );

  it("lets an unticked task line declare and cover nothing", () => {
    const box = (checked: string, inner: string) =>
      `<li class="task-list-item"><input type="checkbox" disabled=""${checked}> ${inner}</li>`;
    const unticked = `<ul>\n${box("", `Part of ${issue(1)}`)}\n${box("", `Refs ${issue(2)}`)}\n</ul>`;
    expect(read(unticked)).toEqual({ declared: false, uncovered: [1, 2] });
    expect(read(`<ul>\n${box(' checked=""', `Part of ${issue(1)}`)}\n</ul>`)).toEqual({ declared: true, uncovered: [] });
  });

  it("reads a link to a comment on an issue as naming it", () => {
    const comment = `<a href="https://github.com/acme/shelter/issues/7#issuecomment-1">#7 (comment)</a>`;
    expect(read(p(`Part of ${comment}`))).toEqual({ declared: true, uncovered: [] });
    expect(read(p(comment)).uncovered).toEqual([7]);
  });

  it("counts the numbers in a title, which is not rendered", () => {
    expect(read("", [], "test: fail on flaky tests (#145, #146/#147)").uncovered).toEqual([145, 146, 147]);
  });
});

describe("plain", () => {
  it("answers nothing for a description GitHub rendered as null", () => {
    expect(plain(null, REPO)).toBe("");
  });
});

describe("problems", () => {
  it("says nothing about a declared pull request whose other mentions are not open issues", () => {
    expect(problems({ declared: true, uncovered: [330] }, new Set())).toEqual([]);
  });

  it("names each open issue left uncovered", () => {
    expect(problems({ declared: true, uncovered: [1, 2, 3] }, new Set([1, 3]))[0]).toContain("#1, #3.");
  });
});

describe("check", () => {
  type Fake = { html: string; login?: string; base?: string; closing?: number[] };
  const github = ({ html, login = "someone", base = "main", closing = [] }: Fake) => ({
    pull: () => ({ title: "fix: #3 and #4", body_html: html, user: { login }, base: { ref: base, repo: { default_branch: "main" } } }),
    closing: () => closing,
    issue: (n: number) => (n === 1 ? { state: "open" } : n === 2 ? { state: "closed" } : n === 3 ? { state: "open", pull_request: {} } : null),
  });

  it("asks only about open issues, not closed ones, pull requests or stray numbers", () => {
    expect(check(9, REPO, github({ html: p(`No issue<br>\nAfter ${issue(2)}`) }))).toEqual([]);
    expect(check(9, REPO, github({ html: p(`No issue<br>\nSee ${issue(1)}`) }))[0]).toContain("#1.");
  });

  it("says that a pull request into another branch closes nothing", () => {
    const found = check(9, REPO, github({ html: p(issue(1)), base: "feat/below" }));
    expect(found.at(-1)).toContain("merges into feat/below");
    expect(found.join(" ")).toContain("Closes #N");
    expect(check(9, REPO, github({ html: p(`Closes ${issue(1)}`), base: "feat/below" }))).toEqual([]);
    expect(check(9, REPO, github({ html: p("No issue"), base: "feat/below" }))).toEqual([]);
  });

  it("skips Dependabot alone, not every app", () => {
    expect(check(9, REPO, github({ html: p(issue(1)), login: "dependabot[bot]" }))).toEqual([]);
    expect(check(9, REPO, github({ html: p(issue(1)), login: "agent[bot]" }))).toHaveLength(2);
  });
});
