import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PetGallery } from "@/components/features/pets/PetGallery";
import { translations } from "@/lib/i18n/translations";
import { setMockLocation } from "../setup/nextMocks";
import { GALLERY_PETS } from "./support/galleryPopulation";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: the Age Group select named its bands by keys under `pets.`, where the dictionary keeps
 * them under `common.`, so every option read "pets.puppyKitten (< 1 yr)" (#429).
 */
describe("the gallery's age filter", () => {
  it.each(["en", "ms"] as const)("names each age band in %s", (language) => {
    setMockLocation("/pets");
    renderWithLanguage(<PetGallery initialPets={GALLERY_PETS} />, { language });

    const { puppyKitten, young, adult, senior } = translations[language].common;
    const select = screen
      .getAllByRole("combobox")
      .find((box) => within(box).queryByText(new RegExp(`^${senior} \\(`)));
    expect(select).toBeDefined();

    const names = within(select!)
      .getAllByRole("option")
      .map((option) => option.textContent ?? "");

    for (const name of [puppyKitten, young, adult, senior]) {
      expect(names.filter((text) => text.startsWith(`${name} (`))).toHaveLength(1);
    }
    expect(names.filter((text) => /^[a-z]+\.[A-Za-z]+/.test(text))).toEqual([]);
  });
});
