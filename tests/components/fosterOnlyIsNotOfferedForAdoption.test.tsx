import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import type { Pet } from "@/types/pet";

// The profile, the quiz and the form reach these; the real modules drag Prisma into jsdom.
vi.mock("@/actions/applications", () => ({ submitApplication: vi.fn() }));
vi.mock("@/actions/donations", () => ({ submitDonationPledgeAction: vi.fn() }));

// The quiz takes its animals from the store, whose fixture holds no foster-only animal.
const store = vi.hoisted(() => ({ pets: [] as unknown[] }));
vi.mock("@/lib/client/petStore", () => ({ usePetStore: () => ({ pets: store.pets }) }));

import { PetDetailDialog } from "@/components/features/pets/PetDetailDialog";
import { PetDetailView } from "@/components/features/pets/PetDetailView";
import { PetMatchQuiz } from "@/components/features/pets/PetMatchQuiz";
import { AdoptionForm } from "@/components/features/adoptions/AdoptionForm";
import { renderWithLanguage, setupUser, makePet } from "./support/render";

/**
 * #425. An Available animal tagged "Needs Socialising" is offered for foster, not adoption. The
 * card and the profile's top button already followed that; these four read the status alone.
 * Each case is paired with an untagged animal, so hiding the button from everyone would fail.
 */
let shy: Pet;
let bolt: Pet;

beforeEach(() => {
  shy = makePet({ name: "Shy", status: "Available", tags: ["Needs Socialising"] });
  bolt = makePet({ name: "Bolt", status: "Available", tags: ["Playful"] });
  store.pets = [shy, bolt];
});

const adoptButton = () => screen.queryByRole("button", { name: /apply to adopt/i });
const fosterLinks = () => screen.queryAllByRole("link", { name: /apply to foster/i });

describe("the gallery's quick view", () => {
  const props = { open: true, onOpenChange: vi.fn(), onStartAdoption: vi.fn() };

  it("offers a foster message, naming the animal, and no adoption", () => {
    renderWithLanguage(<PetDetailDialog pet={shy} {...props} />);

    expect(adoptButton()).not.toBeInTheDocument();
    expect(fosterLinks()).toHaveLength(1);
    expect(fosterLinks()[0].getAttribute("href")).toContain(encodeURIComponent("foster Shy"));
  });

  it("still offers adoption for an untagged animal", () => {
    renderWithLanguage(<PetDetailDialog pet={bolt} {...props} />);

    expect(adoptButton()).toBeEnabled();
    expect(fosterLinks()).toHaveLength(0);
  });
});

describe("the profile's Support tab", () => {
  it("offers a foster message beside the one at the top, and no adoption", () => {
    renderWithLanguage(<PetDetailView initialPet={shy} initialTab="support" />);

    expect(adoptButton()).not.toBeInTheDocument();
    expect(fosterLinks()).toHaveLength(2);
    expect(screen.queryByText(/ready to join a loving permanent household/i)).not.toBeInTheDocument();
  });

  it("still offers adoption twice for an untagged animal", () => {
    renderWithLanguage(<PetDetailView initialPet={bolt} initialTab="support" />);

    expect(screen.getAllByRole("button", { name: /apply to adopt/i })).toHaveLength(2);
    expect(fosterLinks()).toHaveLength(0);
  });
});

describe("the match quiz", () => {
  it("offers adoption for the untagged match only", async () => {
    const user = setupUser();
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} />);
    for (let step = 1; step < 4; step += 1) {
      await user.click(screen.getByRole("button", { name: /next step/i }));
    }
    await user.click(screen.getByRole("button", { name: /calculate best matches/i }));

    // Both animals are in the results, so the missing button is the rule and not a missing match.
    expect(screen.getAllByRole("button", { name: /full profile/i })).toHaveLength(2);
    expect(screen.getByRole("button", { name: /apply to adopt bolt/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /apply to adopt shy/i })).not.toBeInTheDocument();
  });
});

describe("the adoption form", () => {
  const renderForm = (selectedPet: Pet | null) =>
    renderWithLanguage(
      <AdoptionForm open onOpenChange={vi.fn()} selectedPet={selectedPet} allPets={[shy, bolt]} />
    );
  const petSelect = () => screen.getByLabelText(/selected rescue animal/i) as HTMLSelectElement;

  it("neither lists nor preselects a foster-only animal", () => {
    renderForm(null);

    expect(Array.from(petSelect().options).map((o) => o.value)).toEqual(["", bolt.id]);
    expect(petSelect().value).toBe(bolt.id);
  });

  it("says so when opened for one, as /adopt?petId= can", () => {
    renderForm(shy);

    expect(screen.getByRole("status")).toHaveTextContent(/shy is not currently accepting adoption applications/i);
    expect(petSelect().value).toBe("");
  });
});
