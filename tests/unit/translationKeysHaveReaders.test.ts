import { describe, expect, it } from "vitest";
import { translations } from "@/lib/i18n/translations";
import { readRepoFile, sourceFiles } from "../support/sourceTree";

/** Keys a component builds from a pet's training list, as `petDetail.${kind}`. */
const BUILT_AT_RUNTIME = [
  "petDetail.houseTrained",
  "petDetail.leashTrained",
  "petDetail.litterBoxTrained",
];

const leaves = (node: object, prefix = ""): string[] =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [prefix + key] : leaves(value, `${prefix}${key}.`)
  );

/**
 * A key nobody reads is a second copy of some sentence on the page, and a translator who edits it
 * changes nothing on screen.
 *
 * ceiling: a reader is any double-quoted copy of the key in `src`, so a key quoted that way in a
 * comment or for another purpose counts. Parse the calls to `t` if that ever hides one.
 */
describe("the translation dictionary", () => {
  const source = sourceFiles()
    .filter((file) => file !== "src/lib/i18n/translations.ts")
    .map((file) => readRepoFile(file))
    .join("\n");
  const unread = leaves(translations.en)
    .filter((key) => !source.includes(`"${key}"`))
    .sort();

  it("has no key that the site never reads", () => {
    expect(unread).toEqual(BUILT_AT_RUNTIME);
  });

  it("still has the code that builds the listed keys", () => {
    expect(source).toContain("t(`petDetail.${kind}`)");
  });
});
