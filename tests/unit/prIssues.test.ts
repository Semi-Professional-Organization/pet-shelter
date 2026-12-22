import { describe, it, expect } from "vitest";
import { problems, readPullRequest } from "../../scripts/lib/prIssues.mjs";
import { check } from "../../scripts/check-pr-issues.mjs";

/** Tests for `scripts/check-pr-issues.mjs`. Nothing here reaches GitHub. */

const REPO = "acme/shelter";
const read = (body: string, title = "fix: a thing") => readPullRequest({ title, body }, REPO);

describe("readPullRequest", () => {
  it.each([
    "Closes #12",
    "closes: #12",
    "This fixes #12.",
    "Resolved #12",
    "Part of #12",
    "Closes https://github.com/acme/shelter/issues/12",
    "Fixes acme/shelter#12",
    "- Closes #12\r\n",
  ])("takes %j as a declaration that covers the issue", (body) => {
    expect(read(body)).toEqual({ declared: true, uncovered: [] });
  });

  it.each(["No issue", "no issue.", "- No issue: a typo", "Some text.\n\nNo issue\n"])("takes %j as naming none", (body) => {
    expect(read(body).declared).toBe(true);
  });

  it.each(["", "See #12", "Refs #12", "No issue was found with the form.", "There is no issue"])(
    "does not take %j as a declaration",
    (body) => {
      expect(read(body).declared).toBe(false);
    },
  );

  // The two shapes GitHub silently ignores: a list after one keyword, and a number in a table.
  it("leaves the second number of `Closes #1, #2` uncovered, as GitHub does", () => {
    expect(read("Closes #1, #2").uncovered).toEqual([2]);
  });

  it("leaves a number in prose or a table uncovered", () => {
    expect(read("Fixes ten defects (#204, #273).\n\n| #273 | photo |\n\nNo issue").uncovered).toEqual([204, 273]);
  });

  it.each(["Part of #1, #2 and #3", "Closes #1\nRefs #2, #3", "Closes #1\nRef: #2, and #3"])(
    "lets one `Part of` or `Refs` cover a list: %j",
    (body) => {
      expect(read(body).uncovered).toEqual([]);
    },
  );

  it("counts a number in the title as a mention, and no declaration from it", () => {
    expect(read("", "test: fail on flaky tests, closes #145")).toEqual({ declared: false, uncovered: [145] });
  });

  it.each([
    "`Closes #12`",
    "```\nCloses #12\n```",
    "~~~sh\n#12\n~~~",
    "<!-- Closes #12 -->",
    "other/repo#12",
    "https://github.com/other/repo/issues/12",
    "https://github.com/acme/shelter/pull/12#issuecomment-99",
    "a &#39; entity",
    "# 12 things",
  ])("reads no reference in %j", (body) => {
    expect(read(body)).toEqual({ declared: false, uncovered: [] });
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
  const github = (body: string, userType = "User") => (path: string) => {
    if (path.endsWith("/pulls/9")) return { title: "fix: a thing", body, user: { type: userType } };
    if (path.endsWith("/issues/1")) return { state: "open" };
    if (path.endsWith("/issues/2")) return { state: "closed" };
    if (path.endsWith("/issues/3")) return { state: "open", pull_request: {} };
    return null;
  };

  it("asks only about open issues, not closed ones, pull requests or stray numbers", () => {
    const found = check(9, REPO, github("No issue\n\nAfter #2 and #3, unlike #4."));
    expect(found).toEqual([]);
    expect(check(9, REPO, github("No issue\n\nSee #1."))[0]).toContain("#1.");
  });

  it("passes a bot's pull request unread", () => {
    expect(check(9, REPO, github("Bumps a thing. #1", "Bot"))).toEqual([]);
  });
});
