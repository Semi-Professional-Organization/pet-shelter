import { petTagMatchesSearch } from "@/lib/domain/petTags";
import type { Pet } from "@/types/pet";

/**
 * The one rule for whether a pet matches a free-text catalogue search.
 *
 * A second copy on the server once trimmed the query differently, so `" Luna"` found her in one place
 * and not in the other. Call this rather than write another.
 *
 * An empty or all-whitespace query matches everything: "no search" is not "search for nothing".
 */
export function matchesPetSearch(
  pet: Pick<Pet, "name" | "breed" | "description" | "tags">,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return (
    pet.name.toLowerCase().includes(needle) ||
    pet.breed.toLowerCase().includes(needle) ||
    pet.description.toLowerCase().includes(needle) ||
    pet.tags.some((tag) => petTagMatchesSearch(tag, needle))
  );
}
