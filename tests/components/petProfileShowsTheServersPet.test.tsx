import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import petsFixture from "@/data/pets.json";
import type { Pet } from "@/types/pet";

vi.mock("@/actions/applications", () => ({ submitApplication: vi.fn() }));
vi.mock("@/actions/donations", () => ({ submitDonationPledgeAction: vi.fn() }));

import { PetDetailView } from "@/components/features/pets/PetDetailView";
import { renderWithLanguage, makePet } from "./support/render";

/**
 * The public profile shows the animal the server sent (#307). It used to prefer a copy kept in the
 * browser, which every visitor's browser filled from the bundled `src/data/pets.json`, so each
 * published animal whose id is in that file showed the file's fee, status and text.
 */
const bundled = petsFixture[0] as Pet;

const served = makePet({
  id: bundled.id,
  name: bundled.name,
  adoptionFee: "RM 150",
  status: "Adopted",
  description: "Edited in the admin after the file was written.",
});

describe("a profile whose id is also in the bundled file", () => {
  it("shows the server's fee, status and text", () => {
    expect(bundled.adoptionFee).not.toBe(served.adoptionFee);
    expect(bundled.status).toBe("Available");

    renderWithLanguage(<PetDetailView initialPet={served} />);

    expect(screen.getAllByText(/RM 150/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Adopted").length).toBeGreaterThan(0);
    expect(screen.getByText("Edited in the admin after the file was written.")).toBeInTheDocument();
    expect(screen.queryByText(bundled.description)).not.toBeInTheDocument();
  });

  it("offers foster and not adoption once staff tag the animal, which the file never says", () => {
    const tagged = makePet({ ...bundled, tags: ["Needs Socialising"] });

    renderWithLanguage(<PetDetailView initialPet={tagged} />);

    expect(screen.getByRole("link", { name: /apply to foster/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apply to adopt/i })).not.toBeInTheDocument();
  });

  it("ignores a copy an earlier visit left in the browser", () => {
    localStorage.setItem(
      "hope_for_strays_pets_v1",
      JSON.stringify([{ ...bundled, description: "Left in this browser." }])
    );

    renderWithLanguage(<PetDetailView initialPet={served} />);

    expect(screen.queryByText("Left in this browser.")).not.toBeInTheDocument();
    expect(screen.getByText("Edited in the admin after the file was written.")).toBeInTheDocument();
  });
});
