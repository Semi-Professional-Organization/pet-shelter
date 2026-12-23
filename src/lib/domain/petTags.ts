/**
 * The one way to recognise a pet tag that carries meaning: a training row, a foster placement, a
 * match quiz score, a search. Tags are free text the admin form edits, and each reader used to fold
 * them its own way, so "house_trained" was understood and "needs-socialising" was not.
 *
 * ceiling: a tag matches only when it spells a known name once case, spaces, underscores, dashes and
 * the pasted invisible characters below are dropped. Anything else is left alone rather than guessed
 * at: synonyms ("Housebroken"), qualified tags ("House trained?", "Mostly house-trained"), trailing
 * punctuation ("House-trained."), full-width letters (NFKC would fold them), emoji variation
 * selectors, and any language but English ("Terlatih Tandas"). Upgrade path: a tag table with fixed
 * values (the unused PetTag model).
 */
export function petTagKey(tag: string): string {
  // String() keeps a NULL tag element from throwing. Prisma refuses a row that holds one, but not
  // every caller's tags come through it.
  // \s covers the BOM. \p{Pd} is every Unicode dash and hyphen and \u2212 the minus sign. The
  // rest are the invisible characters Word and web pages paste: soft hyphen, zero-width space
  // and joiners, left-to-right and right-to-left marks, word joiner. Not all of \p{Cf}: that
  // would also drop bidi overrides, so a tag shown reversed would still count.
  return String(tag).toLowerCase().replace(/[\s_\p{Pd}\u2212\u00AD\u200B-\u200F\u2060]+/gu, "");
}

/**
 * The separate tags in one typed as a list, such as "House-Trained, Leash Trained". Empty for a
 * NULL or non-string element.
 *
 * ceiling: splits on commas and semicolons only, and reads each part alone, so the second half of
 * "Not House-Trained, Leash Trained" counts even if the "not" was meant for both, and "House trained,
 * not yet reliable" counts as house trained. Same upgrade path.
 */
export function petTagParts(tag: string): string[] {
  if (typeof tag !== "string") return [];
  return tag.split(/[,;]/).map((part) => part.trim()).filter((part) => part !== "");
}

/** Whether any of the tags is one of these names, in any spelling `petTagKey` folds. */
export function hasPetTag(tags: readonly string[], names: readonly string[]): boolean {
  const wanted = new Set(names.map(petTagKey));
  return tags.flatMap(petTagParts).some((part) => wanted.has(petTagKey(part)));
}

/**
 * Whether a free-text search finds this tag: by the text as typed, or by its key, so "house trained"
 * finds "House-Trained". `needle` is the trimmed, lower-cased query.
 *
 * ceiling: a query of several words is looked for across the tag's word boundaries, so "is a" finds
 * "Disabled". It only widens a search. Upgrade path: match word by word.
 */
export function petTagMatchesSearch(tag: string, needle: string): boolean {
  if (typeof tag !== "string") return false;
  if (tag.toLowerCase().includes(needle)) return true;

  const needleKey = petTagKey(needle);
  if (needleKey === "") return false;
  // Part of a key counts only when the query was itself several words. Otherwise joining the words
  // would invent matches: "leo" would find "Gentle Old Boy".
  const key = petTagKey(tag);
  return needleKey === needle ? key === needleKey : key.includes(needleKey);
}
