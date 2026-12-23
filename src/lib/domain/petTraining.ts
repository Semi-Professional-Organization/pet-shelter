import { petTagKey, petTagParts } from "@/lib/domain/petTags";

/**
 * Which training a pet's free-text tags record, for the Training row (pet page and gallery
 * quick view), the tag chips it replaces, and the match quiz. Domain, not presentation,
 * because the quiz scoring needs it. React-free: the icons live in
 * `components/features/pets/PetTraining.tsx`, the same split as `PetStatusIcon`.
 *
 * Each kind is also its key under `petDetail` in the translation dictionaries.
 * The order here is the order the row shows them in.
 */
export const TRAINING_KINDS = ["houseTrained", "litterBoxTrained", "leashTrained"] as const;

export type TrainingKind = (typeof TRAINING_KINDS)[number];

/** House or litter box training: what the match quiz counts toward an easy first pet. */
export function isToiletTraining(kind: TrainingKind | undefined): boolean {
  return kind === "houseTrained" || kind === "litterBoxTrained";
}

// Each kind's own name is its tag key ("houseTrained" -> "housetrained"), so a new kind matches
// without a second list. Aliases are the only extra entries. That makes the kind names a data
// contract: renaming one changes which stored tags match, so add the old name as an alias.
const KIND_BY_TAG_KEY = new Map<string, TrainingKind>([
  ...TRAINING_KINDS.map((kind) => [kind.toLowerCase(), kind] as const),
  ["littertrained", "litterBoxTrained"],
]);

/** The training one tag records on its own. A combined tag is `trainingKindsIn`'s job. */
export function trainingKindFor(tag: string): TrainingKind | undefined {
  return KIND_BY_TAG_KEY.get(petTagKey(tag));
}

/** The training a pet's tags record, once each, in display order. Absent means unknown, never "no". */
export function trainingKindsIn(tags: readonly string[]): TrainingKind[] {
  const present = new Set(tags.flatMap(petTagParts).map(trainingKindFor));
  return TRAINING_KINDS.filter((kind) => present.has(kind));
}

/**
 * The tags left to show as chips: training tags drop out, because the Training row shows them. A
 * combined tag keeps its other parts, and one that records no training stays exactly as typed.
 */
export function tagsWithoutTraining(tags: readonly string[]): string[] {
  return tags.flatMap((tag) => {
    const parts = petTagParts(tag);
    const rest = parts.filter((part) => trainingKindFor(part) === undefined);
    return rest.length === parts.length ? [tag] : rest;
  });
}
