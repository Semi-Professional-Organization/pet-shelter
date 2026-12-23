import { describe, expect, it } from "vitest";
import ts from "typescript";
import { readRepoFile, sourceFiles } from "../support/sourceTree";

/**
 * Every `toLocaleString`, `toLocaleDateString` and `toLocaleTimeString` in `src/` names a locale (#148).
 *
 * Without one the machine decides. A browser set to German showed the public wishlist price RM 2,400 as
 * `RM 2.400`, and a server and a browser that disagree are a hydration mismatch. No test of the output
 * can catch it: where the tests run, a number comes out the same with and without `"en-MY"`.
 *
 * ceiling: reads calls by name, so it does not see `Intl.NumberFormat()` without a locale, a method
 * taken off its object first, or a locale held in a variable that is undefined. Add the first when
 * `src/` starts to use it.
 */
const FORMATTERS = new Set(["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]);

/** The line and text of every call in `source` that leaves the locale to the machine. */
function callsWithoutLocale(file: string, source: string): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      FORMATTERS.has(node.expression.name.text)
    ) {
      const locale = node.arguments[0]?.getText(tree);
      if (locale === undefined || locale === "undefined" || locale === "[]") {
        const { line } = tree.getLineAndCharacterOfPosition(node.expression.name.getStart(tree));
        found.push(`${file}:${line + 1} ${node.getText(tree)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

describe("formatting for display", () => {
  it("names a locale in every call under src/", () => {
    const calls = sourceFiles().filter((file) => /\.toLocale(Date|Time)?String\(/.test(readRepoFile(file)));

    // The scan has to have met the calls that people see.
    expect(calls).toContain("src/components/features/needs/RehabNeedsSection.tsx");
    expect(calls.flatMap((file) => callsWithoutLocale(file, readRepoFile(file)))).toEqual([]);
  });

  it.each([
    ["a number", "price.toLocaleString()"],
    ["a date", "new Date(iso).toLocaleDateString()"],
    ["a time", "new Date(iso).toLocaleTimeString()"],
    ["a value that may be missing", "price?.toLocaleString()"],
    ["options and no locale", "date.toLocaleDateString(undefined, { month: 'short' })"],
    ["an empty list of locales", "price.toLocaleString([])"],
  ])("refuses %s", (_what, call) => {
    expect(callsWithoutLocale("probe.tsx", `const a = 1;\nconst b = <b>{${call}}</b>;`)).toEqual([`probe.tsx:2 ${call}`]);
  });

  it.each([
    ["a named locale", 'price.toLocaleString("en-MY")'],
    ["a locale chosen by language", 'date.toLocaleDateString(isMs ? "ms-MY" : "en-MY", {})'],
    ["the words in a comment", "price /* .toLocaleString() */"],
    ["the words in a string", '"price.toLocaleString()"'],
  ])("accepts %s", (_what, code) => {
    expect(callsWithoutLocale("probe.tsx", `const b = <b>{${code}}</b>;`)).toEqual([]);
  });
});
