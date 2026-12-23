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
 * Two more things close an issue against what the description says of it, and both fail the check.
 * A commit message's closing keyword: this repository squashes with the commit messages, and
 * GitHub's list leaves them out (three merged pull requests had such a commit and an empty list,
 * read 2026-12-23). And a sentence GitHub reads as closing an issue the description calls
 * `Part of` or `Refs`: "Part of #1. This does not fix #1." closes #1.
 *
 * ceiling: this checks that each issue is declared, not that the work is finished. A wrapped line
 * that starts "no issue." counts as `No issue`, and "not part of #1" as `Part of #1`. Quoted or
 * struck-through text counts, as do the continuation lines of an unticked task item. `Closes` into
 * another branch is trusted to be retargeted: merged where it is, it closes nothing. The list of
 * what will close can lag an edit by a second or two (measured 2026-12-23), less than a CI job takes
 * to start. Accuracy is measured by the cases in `tests/unit/prIssues.test.ts`, whose HTML is
 * GitHub's, and by running the script on merged pull requests. A commit message is read as written,
 * so "the sync closed #1" counts as closing #1 if #1 is open, quoted or not; whoever merges can
 * still write a squash message that drops it, which this cannot see. "No issue-only a typo", with
 * a plain hyphen and no space, is not read as `No issue`: "no issue-tracking link" is prose.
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
      // GitHub follows a `<br>` with a line break of its own. Taken as one, a wrapped line is one
      // break and the end of a paragraph two, which is how a list is told to go on or stop. A table
      // cell and a summary end like a paragraph.
      .replace(/<br\s*\/?>\n?|<\/(?:p|li|h[1-6]|tr|t[dh]|summary|div)>/g, "\n")
      .replace(/<[^>]*>/g, "")
  );
}

/**
 * Reads a pull request's title, rendered description, the issues GitHub says it will close, and its
 * commit messages.
 * @param {{ title?: string, html?: string | null, closing: number[], commits?: string[], isDefault?: boolean }} pull
 * @param {string} repo
 */
export function readPullRequest({ title, html, closing, commits = [], isDefault = true }, repo) {
  // An unticked task box unsays its whole line: it is an option a template left unchosen. The issues
  // on it are still mentions, so the line is broken up, not dropped.
  const text = plain(html, repo).replace(/^[ \t]*\[ \].*$/gm, (line) => line.replace(/part of|refs?|close|fix|resolve/gi, "¤"));
  const numbers = (part) => [...part.matchAll(/⟦(\d+)⟧/g)].map((match) => Number(match[1]));
  const after = (keyword, what) =>
    [...text.matchAll(new RegExp(`(?<![\\w-])${keyword}[ \\t]*:?[ \\t]+${what}`, "gi"))].flatMap((match) => numbers(match[0]));
  // Neither `Part of` nor `Refs` closes anything, so one keyword may cover a list. A pull request, or
  // another repository's issue, is plain text there and must not end it. `&` is rendered `&amp;`.
  // A list may wrap once between two items, beside the mark or the "and" that joins them.
  const item = "(?:⟦\\d+⟧|(?:[\\w.-]+/[\\w.-]+)?#\\d+)";
  const gap = "(?:[ \\t]+|[ \\t]*\\n[ \\t]*)";
  const join = `(?:[ \\t]*(?:,|&amp;|&|/)(?:${gap})?(?:and${gap})?|${gap}and${gap})`;
  const many = `${item}(?:${join}${item})*`;

  const partOf = after("part of", many);
  const refs = after("refs?", many);
  // As GitHub reads them: a keyword before every number.
  const closes = isDefault ? closing : after("(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)", "⟦\\d+⟧");
  // Punctuation ends the phrase only before a space: a wrapped "no issue-tracking link" is prose.
  // A long dash or a bracket needs no space; no word is spelled with one.
  const noIssue = /^[ \t]*no issue(?:[ \t]*$|[ \t]*[.,;:!-](?=\s|$)|[ \t]*[–—(])/im.test(text);
  // What GitHub's Revert button writes. The pull request it names is plain text here, and no issue.
  const reverts = /^[ \t]*reverts[ \t]+(?:[\w.-]+\/[\w.-]+)?#\d+/im.test(text);
  // A title is not rendered, so its numbers are read as written.
  const titled = [...(title ?? "").matchAll(/(?<![\w&])#(\d+)(?!\w)/g)].map((match) => Number(match[1]));

  // A commit's keyword, read as GitHub reads one on the default branch: before every number, which
  // may carry this repository's name or be the issue's address.
  const here = `(?:${escape(repo)})?#(\\d+)(?![\\w-])|https://github\\.com/${escape(repo)}/issues/(\\d+)(?!\\d)`;
  const keyword = new RegExp(`(?<![\\w-])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \\t]+(?:${here})`, "gi");
  const inCommits = isDefault ? commits.flatMap((message) => [...message.matchAll(keyword)].map((match) => Number(match[1] ?? match[2]))) : [];
  const ascending = (list) => [...new Set(list)].sort((a, b) => a - b);

  const covered = new Set([...closes, ...partOf, ...refs]);
  return {
    declared: closes.length > 0 || partOf.length > 0 || noIssue || reverts,
    uncovered: ascending([...titled, ...numbers(text)].filter((number) => !covered.has(number))),
    // Closed by the merge without the description saying so.
    commitCloses: ascending(inCommits.filter((number) => !closes.includes(number))),
    // Closed by the merge while the description says it is only part of the issue, or a reference.
    mixed: isDefault ? ascending(closes.filter((number) => partOf.includes(number) || refs.includes(number))) : [],
  };
}

/**
 * What to tell the author; empty when the pull request passes. `open` holds the open issues.
 * @param {{ declared: boolean, uncovered: number[], commitCloses?: number[], mixed?: number[] }} read
 * @param {Set<number>} open
 * @param {{ base?: string, isDefault?: boolean }} [target]
 */
export function problems({ declared, uncovered, commitCloses = [], mixed = [] }, open, { base, isDefault } = { isDefault: true }) {
  const found = [];
  const list = (numbers) => numbers.map((n) => `#${n}`).join(", ");
  if (!declared) found.push("The description does not say which issue this is for. Add `Closes #N`, `Part of #N`, or a line reading `No issue`.");
  const byCommit = commitCloses.filter((number) => open.has(number));
  if (byCommit.length > 0) {
    found.push(
      `A commit message has a closing keyword before an open issue the description does not close: ${list(byCommit)}. ` +
        "The squash carries commit messages into the default branch, so the merge would close it. " +
        "Write `Closes #N` in the description if that is meant, or reword the commit.",
    );
  }
  const both = mixed.filter((number) => open.has(number));
  if (both.length > 0) {
    found.push(
      `GitHub will close ${list(both)} on merge, but the description also says ` + "`Part of` or `Refs` for it. " +
        "Reword the sentence GitHub reads as a closing keyword, or leave only `Closes #N`.",
    );
  }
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
