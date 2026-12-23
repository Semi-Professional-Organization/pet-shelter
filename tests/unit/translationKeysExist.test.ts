import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { translations, type Language } from "@/lib/i18n/translations";

/**
 * `t(path, fallback)` returns the fallback, and then the path itself, when a key is in neither
 * dictionary. So a key nobody added renders English on the Malay site, or the literal path, with
 * nothing failing (#125, #429). This reads every literal key the source hands to `t` and looks it
 * up in both dictionaries.
 *
 * ceiling: literal keys only. A key built at run time or read out of a record never reaches this
 * scan; type such a record as `TranslationKey`, as `AGE_BAND_LABEL_KEYS` is, so the compiler
 * checks it. The upgrade is `t` itself taking `TranslationKey`, which makes this file redundant.
 */
const SRC = join(process.cwd(), "src");
const LITERAL_KEY = /\b(?:t|untypedT)\(\s*["'`]([A-Za-z]+(?:\.[A-Za-z0-9]+)+)["'`]/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function resolves(language: Language, key: string): boolean {
  let node: unknown = translations[language];
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string";
}

function literalKeys(): { key: string; file: string }[] {
  return sourceFiles(SRC).flatMap((path) => {
    const file = relative(process.cwd(), path).replaceAll("\\", "/");
    return [...readFileSync(path, "utf8").matchAll(LITERAL_KEY)].map((match) => ({ key: match[1], file }));
  });
}

describe("translation keys the source calls", () => {
  const found = literalKeys();

  it("finds the calls it is meant to check", () => {
    // A scan that matches nothing passes every case below.
    expect(found.length).toBeGreaterThan(200);
    expect(found.some(({ key }) => key === "common.backToAllPets")).toBe(true);
  });

  it.each(["en", "ms"] as const)("all exist in the %s dictionary", (language) => {
    const missing = found
      .filter(({ key }) => !resolves(language, key))
      .map(({ key, file }) => `${key} (${file})`);

    expect([...new Set(missing)].sort()).toEqual([]);
  });
});
