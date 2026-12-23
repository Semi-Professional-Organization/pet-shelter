/**
 * What a pull request says about the issues it names. Pure; `scripts/check-pr-issues.mjs` does the
 * reading from GitHub.
 *
 * GitHub closes an issue on merge only for a closing keyword directly before its number, once per
 * issue. `Closes #1, #2` closes #1 alone, and a number in a table closes nothing. #273 stayed open
 * that way after #330 fixed it.
 *
 * GitHub does the reading: what will close comes from its own list, and mentions are the issue links
 * in the description as it renders it, so code, comments and Markdown need no rules here. Only
 * `Part of`, `Refs` and `No issue`, which mean nothing to GitHub, are read from that rendering. So are
 * the closing keywords of a pull request into another branch, for which GitHub lists nothing.
 *
 * ceiling: this checks that each issue is declared, not that the work is finished. A wrapped line
 * that starts "no issue." counts as `No issue`, and "not part of #1" as `Part of #1`. Quoted or
 * struck-through text counts, as do the continuation lines of an unticked task item. `Closes` into
 * another branch is trusted to be retargeted: merged where it is, it closes nothing. The list of
 * what will close can lag an edit by a second or two (measured 2026-12-23), less than a CI job takes
 * to start. Accuracy is measured by the cases in `tests/unit/prIssues.test.ts`, whose HTML is
 * GitHub's, and by running the script on merged pull requests. Commit messages are not read, and
 * `Part of` is not compared with what GitHub will close; see `tasks/open/`.
 */

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The rendered description as lines of text, with each link to an issue of this repository written
 * `⟦N⟧`. A link to a pull request goes to `/pull/N`, so it stays plain text.
 */
export function plain(html, repo) {
  return (
    (html ?? "")
      // A marker, not a space: `Refs `x` #1` must not read as `Refs #1`.
      .replace(/<(pre|code)\b[\s\S]*?<\/\1>/g, "¤")
      .replace(new RegExp(`<a\\b[^>]*\\bhref="https://github\\.com/${escape(repo)}/issues/(\\d+)(?:#[^"]*)?"[^>]*>[\\s\\S]*?</a>`, "gi"), "⟦$1⟧")
      // An unticked task box is kept as `[ ]`, so its line can be told apart.
      .replace(/<input\b[^>]*type="checkbox"[^>]*>/g, (box) => (/\bchecked\b/.test(box) ? "" : "[ ] "))
      .replace(/<br\s*\/?>|<\/(?:p|li|h[1-6]|tr|div)>/g, "\n")
      .replace(/<[^>]*>/g, "")
  );
}

/** Reads a pull request's title, rendered description, and the issues GitHub says it will close. */
export function readPullRequest({ title, html, closing, isDefault = true }, repo) {
  // An unticked task box unsays its whole line: it is an option a template left unchosen. The issues
  // on it are still mentions, so the line is broken up, not dropped.
  const text = plain(html, repo).replace(/^[ \t]*\[ \].*$/gm, (line) => line.replace(/part of|refs?|close|fix|resolve/gi, "¤"));
  const numbers = (part) => [...part.matchAll(/⟦(\d+)⟧/g)].map((match) => Number(match[1]));
  const after = (keyword, what) =>
    [...text.matchAll(new RegExp(`(?<![\\w-])${keyword}[ \\t]*:?[ \\t]+${what}`, "gi"))].flatMap((match) => numbers(match[0]));
  // Neither `Part of` nor `Refs` closes anything, so one keyword may cover a list. A pull request, or
  // another repository's issue, is plain text there and must not end it. `&` is rendered `&amp;`.
  const item = "(?:⟦\\d+⟧|(?:[\\w.-]+/[\\w.-]+)?#\\d+)";
  const join = "(?:[ \\t]*(?:,|&amp;|&|/)[ \\t]*(?:and[ \\t]+)?|[ \\t]+and[ \\t]+)";
  const many = `${item}(?:${join}${item})*`;

  const partOf = after("part of", many);
  const refs = after("refs?", many);
  // As GitHub reads them: a keyword before every number.
  const closes = isDefault ? closing : after("(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)", "⟦\\d+⟧");
  // Punctuation ends the phrase only before a space: a wrapped "no issue-tracking link" is prose.
  const noIssue = /^[ \t]*no issue(?:[ \t]*$|[ \t]*[.,;:–—-](?=\s|$)|[ \t]*\()/im.test(text);
  // A title is not rendered, so its numbers are read as written.
  const titled = [...(title ?? "").matchAll(/(?<![\w&])#(\d+)(?!\w)/g)].map((match) => Number(match[1]));

  const covered = new Set([...closes, ...partOf, ...refs]);
  return {
    declared: closes.length > 0 || partOf.length > 0 || noIssue,
    uncovered: [...new Set([...titled, ...numbers(text)])].filter((number) => !covered.has(number)).sort((a, b) => a - b),
  };
}

/** What to tell the author; empty when the pull request passes. `open` holds the open issues. */
export function problems({ declared, uncovered }, open, { base, isDefault } = { isDefault: true }) {
  const found = [];
  if (!declared) found.push("The description does not say which issue this is for. Add `Closes #N`, `Part of #N`, or a line reading `No issue`.");
  const loose = uncovered.filter((number) => open.has(number));
  if (loose.length > 0) {
    found.push(
      `Open issues named without saying what this pull request does to them: ${loose.map((n) => `#${n}`).join(", ")}. ` +
        "For each, write `Closes #N` (the keyword before every number), `Part of #N`, or `Refs #N`.",
    );
  }
  if (found.length > 0 && !isDefault) found.push(`This merges into ${base}: GitHub closes nothing until it targets the default branch.`);
  return found;
}
