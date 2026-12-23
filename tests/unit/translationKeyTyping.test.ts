import { describe, expect, expectTypeOf, it } from "vitest";

import type { useLanguage } from "@/components/providers/LanguageProvider";
import { translations, type TranslationKey } from "@/lib/i18n/translations";
import { genderLabelArgs } from "@/lib/presentation/petLabels";
import type {
  PetStatusFilterOption,
  PetStatusPresentation,
  PetTrackOption,
} from "@/lib/presentation/petStatusPresentation";

type T = ReturnType<typeof useLanguage>["t"];

/**
 * `t` falls back to the English text or the bare path when a key is in neither dictionary, so a
 * missing key shows English on the Malay site and nothing fails. Taking `TranslationKey` makes it a
 * compile error. `expectTypeOf` is checked by `npm run typecheck`, not when this file runs.
 */
describe("the keys `t` accepts", () => {
  it("are the dictionary's own, not any string", () => {
    expectTypeOf<Parameters<T>[0]>().toEqualTypeOf<TranslationKey>();
    expect(translations.en.common.available).toBe("Available");
  });

  it("are what the label tables hand it", () => {
    expectTypeOf<PetStatusPresentation["labelKey"]>().toEqualTypeOf<TranslationKey>();
    expectTypeOf<PetStatusFilterOption["labelKey"]>().toEqualTypeOf<TranslationKey>();
    expectTypeOf<PetTrackOption["labelKey"]>().toEqualTypeOf<TranslationKey>();
    expectTypeOf<ReturnType<typeof genderLabelArgs>[0]>().toEqualTypeOf<TranslationKey>();
    expect(genderLabelArgs("Male")[0]).toBe("common.male");
  });
});
