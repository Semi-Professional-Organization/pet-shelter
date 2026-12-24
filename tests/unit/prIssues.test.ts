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
/** What the description declares; the commit and contradiction facts have their own tests. */
const said = ({ declared, uncovered }: { declared: boolean; uncovered: number[] }) => ({ declared, uncovered });
const read = (html: string, closing: number[] = [], title = "fix: a thing") => said(readPullRequest({ title, html, closing }, REPO));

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
    p("No issue!"),
    p("No issue—a typo"),
    p("No issue–a typo"),
    // What GitHub's Revert button writes: the reverted pull request, which is no issue.
    p(`Reverts ${pr(444)}`),
    p("Reverts other/repo#444"),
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
    p(`This reverts ${pr(444)} in part`),
  ])("does not take %j as a declaration", (html) => {
    expect(read(html).declared).toBe(false);
  });

  it("lets one `Part of` or `Refs` cover a list", () => {
    expect(read(p(`Part of ${issue(1)}, ${issue(2)} and ${issue(3)}<br>\nRefs: ${issue(4)}, and ${issue(5)}`)).uncovered).toEqual([]);
  });

  // A list wrapped in the source: GitHub renders the line break as `<br>` and a newline.
  it.each([
    `Refs ${issue(1)},<br>\n${issue(2)} and<br>\n${issue(3)}`,
    `Part of ${issue(1)}, ${issue(2)},<br>\nand ${issue(3)}`,
    `Refs ${issue(1)}<br>\nand ${issue(2)} &amp;<br>\n${issue(3)}`,
  ])("reads a wrapped list %j to its end", (inner) => {
    expect(read(p(inner)).uncovered).toEqual([]);
  });

  it("ends a list at a line break that no joining word or mark spans, and at a paragraph", () => {
    expect(read(p(`Refs ${issue(1)}<br>\n${issue(2)} is something else`)).uncovered).toEqual([2]);
    expect(read(`${p(`Refs ${issue(1)},`)}\n${p(issue(2))}`).uncovered).toEqual([2]);
  });

  // GitHub puts one line break between two cells of a row, and after a summary.
  it("ends a list at the end of a table cell and of a summary", () => {
    const row = `<table role="table">\n<tbody>\n<tr>\n<td>Refs ${issue(1)},</td>\n<td>${issue(2)}</td>\n</tr>\n</tbody>\n</table>`;
    expect(read(row).uncovered).toEqual([2]);
    expect(read(row.replaceAll("td>", "th>")).uncovered).toEqual([2]);
    expect(read(`<details><summary>Refs ${issue(1)},</summary>\n${issue(2)}\n</details>`).uncovered).toEqual([2]);
  });

  it("names an issue GitHub will close that the description also calls part of or a reference", () => {
    const html = p(`Part of ${issue(1)}. This does not fix ${issue(1)}.<br>\nRefs ${issue(2)}, closes ${issue(3)}`);
    expect(readPullRequest({ title: "fix: a thing", html, closing: [1, 3] }, REPO).mixed).toEqual([1]);
    expect(readPullRequest({ title: "fix: a thing", html, closing: [3] }, REPO).mixed).toEqual([]);
  });

  describe("commit messages, which the squash carries into the default branch", () => {
    const commits = (messages: string[], closing: number[] = [], isDefault = true) =>
      readPullRequest({ title: "fix: a thing", html: p("No issue"), closing, commits: messages, isDefault }, REPO).commitCloses;

    it("reads a closing keyword before a number, as GitHub does", () => {
      expect(commits(["fix: a thing\n\nCloses #7, #8 and fixes: #9", "docs: x\n\nresolved acme/shelter#10"])).toEqual([7, 9, 10]);
      expect(commits(["fix: a thing\n\nFixes https://github.com/acme/shelter/issues/11."])).toEqual([11]);
    });

    it("leaves out what the description already closes, other repositories and other words", () => {
      expect(commits(["fix: x\n\nCloses #7 and closes #8"], [7])).toEqual([8]);
      expect(commits(["fix: x\n\nCloses other/repo#7, discloses #8, prefix #9, Refs #10, closes PR#11, closes #12a"])).toEqual([]);
    });

    it("reads none for a pull request into another branch, where no squash reaches the default one", () => {
      expect(commits(["fix: x\n\nCloses #7"], [], false)).toEqual([]);
    });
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
    const stacked = (html: string) => said(readPullRequest({ title: "fix: a thing", html, closing: [], isDefault: false }, REPO));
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

  it("names an open issue a commit message closes without the description saying so", () => {
    const found = problems({ declared: true, uncovered: [], commitCloses: [1, 2], mixed: [] }, new Set([2]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/commit message.*#2\./);
    expect(found[0]).toContain("`Closes #N`");
  });

  it("names an open issue the merge closes against what the description says of it", () => {
    const found = problems({ declared: true, uncovered: [], commitCloses: [], mixed: [1, 2] }, new Set([1]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/will close #1 /);
  });

  it("names each open issue left uncovered", () => {
    expect(problems({ declared: true, uncovered: [1, 2, 3] }, new Set([1, 3]))[0]).toContain("#1, #3.");
  });
});

describe("check", () => {
  type Fake = { html: string; login?: string; base?: string; closing?: number[]; commits?: string[] };
  const github = ({ html, login = "someone", base = "main", closing = [], commits = [] }: Fake) => ({
    commits: () => commits,
    pull: () => ({ title: "fix: #3 and #4", body_html: html, user: { login }, base: { ref: base, repo: { default_branch: "main" } } }),
    closing: () => closing,
    issue: (n: number) => (n === 1 ? { state: "open" } : n === 2 ? { state: "closed" } : n === 3 ? { state: "open", pull_request: {} } : null),
  });

  it("asks only about open issues, not closed ones, pull requests or stray numbers", () => {
    expect(check(9, REPO, github({ html: p(`No issue<br>\nAfter ${issue(2)}`) }))).toEqual([]);
    expect(check(9, REPO, github({ html: p(`No issue<br>\nSee ${issue(1)}`) }))[0]).toContain("#1.");
  });

  it("looks up the issues only a commit or a contradiction names, and asks about the open ones", () => {
    expect(check(9, REPO, github({ html: p("No issue"), commits: ["fix: x\n\nCloses #1, closes #2"] }))).toEqual([expect.stringContaining("#1.")]);
    expect(check(9, REPO, github({ html: p(`Part of ${issue(1)}, does not fix ${issue(1)}`), closing: [1] }))).toEqual([expect.stringContaining("will close #1 ")]);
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
