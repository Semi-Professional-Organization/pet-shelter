/**
 * What a pull request says about the issues it names. Pure; `scripts/check-pr-issues.mjs` does the
 * reading from GitHub.
 *
 * GitHub closes an issue on merge only for a closing keyword directly before its number, once per
 * issue. `Closes #1, #2` closes #1 alone, and a number in a table closes nothing. #273 stayed open
 * that way after #330 fixed it.
 *
 * ceiling: this checks that each issue is declared, not that the work is finished. It reads a
 * simplified Markdown: comments, fenced blocks and inline code are dropped, while indented code
 * blocks and reference-style links are read as prose, which can only ask for one declaration more.
 */

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `#12`, `owner/name#12` or the issue's URL, for this repository only. Captures the number. */
function reference(repo) {
  const name = escape(repo);
  return `(?:https://github\\.com/${name}/issues/|(?<![\\w/&#-])(?:${name})?#)(\\d+)(?![\\w-])`;
}

/** The text GitHub would link from: a number inside code or a comment is not a reference. */
export function prose(text) {
  return (text ?? "")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm, " ")
    .replace(/(`+)(?:(?!\1)[^\n])+\1/g, " ");
}

/**
 * Reads the declarations from the description, where GitHub acts on a closing keyword, and the
 * mentions from the title and the description.
 */
export function readPullRequest({ title, body }, repo) {
  const ref = reference(repo);
  const description = prose((body ?? "").replace(/\r\n?/g, "\n"));
  const numbers = (text) => [...text.matchAll(new RegExp(ref, "gi"))].map((match) => Number(match[1]));
  const after = (keyword, list) =>
    [...description.matchAll(new RegExp(`\\b(?:${keyword})\\b[ \\t]*:?[ \\t]+${list}`, "gi"))].flatMap((match) => numbers(match[0]));

  const closes = after("close[sd]?|fix(?:es|ed)?|resolve[sd]?", ref);
  // `Part of` and `Refs` close nothing, so one keyword may cover a list.
  const many = `${ref}(?:(?:[ \\t]*,[ \\t]*(?:and[ \\t]+)?|[ \\t]+and[ \\t]+)${ref})*`;
  const partOf = after("part of", many);
  const refs = after("refs?", many);
  const noIssue = /^[ \t]*(?:[-*][ \t]+)?no issue[ \t]*(?:$|[.:(—-])/im.test(description);

  const covered = new Set([...closes, ...partOf, ...refs]);
  return {
    declared: closes.length > 0 || partOf.length > 0 || noIssue,
    uncovered: [...new Set([...numbers(prose(title)), ...numbers(description)])]
      .filter((number) => !covered.has(number))
      .sort((a, b) => a - b),
  };
}

/** What to tell the author; empty when the pull request passes. `open` holds the open issues. */
export function problems({ declared, uncovered }, open) {
  const found = [];
  if (!declared) found.push("The description does not say which issue this is for. Add `Closes #N`, `Part of #N`, or a line reading `No issue`.");
  const loose = uncovered.filter((number) => open.has(number));
  if (loose.length > 0) {
    found.push(
      `Open issues named without saying what this pull request does to them: ${loose.map((n) => `#${n}`).join(", ")}. ` +
        "For each, write `Closes #N` (the keyword before every number), `Part of #N`, or `Refs #N`.",
    );
  }
  return found;
}
