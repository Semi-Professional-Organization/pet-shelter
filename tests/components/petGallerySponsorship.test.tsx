import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { PetGallery } from "@/components/features/pets/PetGallery";
import { makePet, renderWithLanguage } from "./support/render";

const milo = makePet({
  id: "pet-gallery-rehab-under-test",
  name: "Milo",
  status: "In Rehabilitation",
  tags: ["Sponsor Needed"],
});

function renderGallery(sponsorshipEnabled?: boolean) {
  renderWithLanguage(
    <PetGallery
      initialPets={[milo]}
      showFilters
      syncUrl={false}
      sponsorshipEnabled={sponsorshipEnabled}
    />
  );
}

describe("PetGallery sponsor surfaces", () => {
  it("offers sponsorship while it is on", () => {
    renderGallery(true);
    expect(screen.getByRole("button", { name: /^sponsor care$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sponsor me/i })).toBeInTheDocument();
  });

  it("shows no sponsor button, tag or copy while it is off", () => {
    renderGallery();
    expect(screen.queryByRole("button", { name: /sponsor/i })).not.toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/sponsor|taja|penaja/i);
    // The animal is still listed, with its Details action.
    expect(screen.getByText("Milo")).toBeInTheDocument();
  });
});
