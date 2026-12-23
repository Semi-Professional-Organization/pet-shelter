import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The pet page and quick view reach the server actions, which would pull Prisma into jsdom.
vi.mock("@/actions/applications", () => ({ submitApplication: vi.fn() }));
vi.mock("@/actions/donations", () => ({ submitDonationPledgeAction: vi.fn() }));

import { PetChooserCarousel } from "@/components/features/donations/PetChooserCarousel";
import { PetCard } from "@/components/features/pets/PetCard";
import { PetDetailDialog } from "@/components/features/pets/PetDetailDialog";
import { PetDetailView } from "@/components/features/pets/PetDetailView";
import { withDerivedAge } from "@/lib/domain/petAge";
import type { Language } from "@/lib/i18n/translations";
import type { Pet } from "@/types/pet";
import { makePet, renderWithLanguage } from "./support/render";

const SURFACES: [name: string, ui: (pet: Pet) => React.ReactElement][] = [
  ["the card", (pet) => <PetCard pet={pet} onSelectPet={vi.fn()} />],
  ["the quick view", (pet) => <PetDetailDialog pet={pet} open onOpenChange={vi.fn()} onStartAdoption={vi.fn()} />],
  ["the pet page", (pet) => <PetDetailView initialPet={pet} />],
  ["the donation picker", (pet) => <PetChooserCarousel pets={[pet]} selectedPetId="general" onSelectPet={vi.fn()} />],
];

const born = (birthDate: string) => withDerivedAge(makePet({ birthDate })) as Pet;

function textOf(ui: React.ReactElement, language: Language): string {
  renderWithLanguage(ui, { language });
  // The quick view renders into a portal, outside the render container.
  return document.body.textContent ?? "";
}

describe("a pet's age on the public pages", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T04:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe.each(SURFACES)("%s", (_name, ui) => {
    it.each([
      ["2024-10-01", "2 tahun"],
      ["2026-07-01", "5 bulan"],
    ])("shows a pet born %s as %s in Malay", (birthDate, malay) => {
      const text = textOf(ui(born(birthDate)), "ms");

      expect(text).toContain(malay);
      expect(text).not.toMatch(/\d+ (?:year|month)s?/);
    });

    it("keeps the English age on the English site", () => {
      const text = textOf(ui(born("2024-10-01")), "en");

      expect(text).toContain("2 years");
      expect(text).not.toMatch(/\d+ (?:tahun|bulan)/);
    });
  });
});
