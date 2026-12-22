/**
 * What a pull request says about the issues it names. Pure; `scripts/check-pr-issues.mjs` does the
 * reading from GitHub.
 *
 * GitHub closes an issue on merge only for a closing keyword directly before its number, once per
 * issue. `Closes #1, #2` closes #1 alone, and a number in a table closes nothing. #273 stayed open
 * that way after #330 fixed it.
 *
 * ceiling: this checks that each issue is declared, not that the work is finished. It is not a
 * Markdown parser. A keyword in bold or a number written as a link asks again. A code span is read
 * within one line only, and indented code and deeply indented fences are read as prose, so a
 * declaration written inside them counts. `Closes` passes on a pull request into a branch other
 * than the default, where GitHub closes nothing. If a misread matters, parse with a CommonMark
 * library or ask GitHub for `closingIssuesReferences`. Accuracy is measured by the cases in
 * `tests/unit/prIssues.test.ts` and by running the script on merged pull requests.
 */

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `#12`, `owner/name#12` or the issue's URL, for this repository only. Captures the number. */
function reference(repo) {
  const name = escape(repo);
  return `(?:https://github\\.com/${name}/issues/|(?:(?<![\\w&#])|(?<![\\w/])${name})#)(\\d+)(?!\\w)`;
}

/** A fenced block (to its close, or the end), an inline code span, or a comment. */
const NOT_PROSE = new RegExp(
  [
    // A backtick fence's info string holds no backtick, so ``` x ``` on one line is a span.
    String.raw`^ {0,3}(?:(\x60{3,})(?![^\n]*\x60)|(~{3,}))[^\n]*(?:\n|$)[\s\S]*?(?:^ {0,3}(?=[\x60~])\1\2[\x60~]*[ \t]*$|(?![\s\S]))`,
    // As in CommonMark, only a run of the same length closes a span.
    String.raw`(?<!\x60)(\x60+)(?!\x60)(?:(?!(?<!\x60)\3(?!\x60))[^\n])+(?<!\x60)\3(?!\x60)`,
    String.raw`<!--[\s\S]*?-->`,
    // Unclosed, it hides the rest only when it opens a line; mid-sentence GitHub shows it as text.
    String.raw`^ {0,3}<!--[\s\S]*`,
  ].join("|"),
  "gm",
);

/**
 * The text GitHub would link from: a number inside code or a comment is not a reference. One pass,
 * so whichever opens first wins: a `<!--` quoted in code hides nothing.
 */
export function prose(text) {
  return (text ?? "").replace(/\r\n?/g, "\n").replace(NOT_PROSE, " ");
}

/**
 * Reads the declarations from the description, where GitHub acts on a closing keyword, and the
 * mentions from the title and the description.
 */
export function readPullRequest({ title, body }, repo) {
  const ref = reference(repo);
  const description = prose(body);
  const numbers = (text) => [...text.matchAll(new RegExp(ref, "gi"))].map((match) => Number(match[1]));
  const after = (keyword, list) =>
    [...description.matchAll(new RegExp(`\\b(?:${keyword})\\b[ \\t]*:?[ \\t]+${list}`, "gi"))].flatMap((match) => numbers(match[0]));

  const closes = after("close[sd]?|fix(?:es|ed)?|resolve[sd]?", ref);
  // `Part of` and `Refs` close nothing, so one keyword may cover a list.
  const many = `${ref}(?:(?:[ \\t]*,[ \\t]*(?:and[ \\t]+)?|[ \\t]+and[ \\t]+)${ref})*`;
  const partOf = after("part of", many);
  const refs = after("refs?", many);
  // Punctuation ends the phrase only before a space: a wrapped "no issue-tracking link" is prose.
  const noIssue = /^[ \t]*(?:[-*][ \t]+(?:\[x\][ \t]+)?)?no issue(?:[ \t]*$|[ \t]*[.,;:–—-](?=\s|$)|[ \t]*\()/im.test(description);

  const covered = new Set([...closes, ...partOf, ...refs]);
  return {
    noIssue,
    // What the description says it closes or is part of; `check` asks whether any is an issue.
    declaring: [...new Set([...closes, ...partOf])],
    uncovered: [...new Set([...numbers(prose(title)), ...numbers(description)])]
      .filter((number) => !covered.has(number))
      .sort((a, b) => a - b),
  };
}

/** What to tell the author; empty when the pull request passes. `open` holds the open issues. */
export function problems({ uncovered }, { declared, open }) {
  const found = [];
  if (!declared) found.push("The description does not say which issue this is for. Add `Closes #N`, `Part of #N`, or a line reading `No issue`, in plain text with the number as `#N`.");
  const loose = uncovered.filter((number) => open.has(number));
  if (loose.length > 0) {
    found.push(
      `Open issues named without saying what this pull request does to them: ${loose.map((n) => `#${n}`).join(", ")}. ` +
        "For each, write `Closes #N` (the keyword before every number), `Part of #N`, or `Refs #N`.",
    );
  }
  return found;
}
