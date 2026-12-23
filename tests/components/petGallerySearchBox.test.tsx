import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PetGallery } from "@/components/features/pets/PetGallery";
import { setMockLocation } from "../setup/nextMocks";
import { GALLERY_PETS } from "./support/galleryPopulation";
import { renderWithLanguage, setupUser } from "./support/render";

/**
 * Tier 4: the search box is a controlled input whose value lives in the address bar, so what a
 * visitor sees while typing depends on how soon the box reads back what it wrote.
 */
describe("the gallery's search box", () => {
  const searchBox = () => screen.getByRole("textbox", { name: "Search" });

  it("holds what was typed, through the URL and back", async () => {
    setMockLocation("/pets");
    renderWithLanguage(<PetGallery initialPets={GALLERY_PETS} />);

    await setupUser().type(searchBox(), "husky mix");

    expect(searchBox()).toHaveValue("husky mix");
    // The address follows the box at intervals, so the last letters reach it a moment later.
    await waitFor(() => expect(window.location.search).toBe("?search=husky+mix"));
    expect(searchBox()).toHaveValue("husky mix");
    expect(screen.getByRole("heading", { level: 3, name: "Luna" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "Rex" })).not.toBeInTheDocument();
  });

  it("keeps a character while `useSearchParams` has not caught up with it", () => {
    setMockLocation("/pets");
    renderWithLanguage(<PetGallery initialPets={GALLERY_PETS} />);

    act(() => {
      fireEvent.change(searchBox(), { target: { value: "l" } });
      // Still inside `act`, so the transition that updates `useSearchParams` has not run. This is
      // the box the next key is added to: put back to "" here, "lu" would arrive as "u".
      expect(searchBox()).toHaveValue("l");
    });

    expect(searchBox()).toHaveValue("l");
  });
});
