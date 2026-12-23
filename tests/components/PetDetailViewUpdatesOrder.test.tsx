import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";

// Doubled for the same reason as in `PetDetailView.test.tsx`: the real modules drag Prisma and
// `pg` into jsdom.
vi.mock("@/actions/applications", () => ({ submitApplication: vi.fn() }));
vi.mock("@/actions/donations", () => ({ submitDonationPledgeAction: vi.fn() }));

import { PetDetailView } from "@/components/features/pets/PetDetailView";
import type { PetUpdate } from "@/types/pet";
import { renderWithLanguage, makePet } from "./support/render";

/**
 * A pet's updates read newest first, whatever order they were stored in (#147).
 *
 * A separate file from `PetDetailView.test.tsx`, whose one update cannot be out of order. Not a
 * `pets.json` id, for the reason given there: the view would show the fixture's record instead.
 */
const update = (id: string, date: string): PetUpdate => ({ id, date, title: `Update ${id}`, content: `Entry ${id}.` });

// Stored neither oldest first nor newest first, so no reversal of this order passes either.
const STORED = [update("middle", "2026-07-01"), update("newest", "2026-09-15"), update("oldest", "2026-03-20")];

function shownDates(): string[] {
  const panel = document.getElementById("panel-updates")!;
  return within(panel)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("time")!.getAttribute("datetime")!);
}

describe("PetDetailView updates feed", () => {
  it("lists the updates newest first", () => {
    const pet = makePet({ id: "pet-updates-order", updates: STORED });

    renderWithLanguage(<PetDetailView initialPet={pet} initialTab="updates" />);

    expect(shownDates()).toEqual(["2026-09-15", "2026-07-01", "2026-03-20"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(
      expect.arrayContaining(["Update newest", "Update middle", "Update oldest"])
    );
  });

  it("leaves the pet's own list in the order it was given", () => {
    const pet = makePet({ id: "pet-updates-order", updates: [...STORED] });

    renderWithLanguage(<PetDetailView initialPet={pet} initialTab="updates" />);

    expect(pet.updates?.map((u) => u.id)).toEqual(["middle", "newest", "oldest"]);
  });
});
