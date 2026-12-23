import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The controller imports this Server Action; the real module pulls Prisma into jsdom.
const submitApplication = vi.hoisted(() => vi.fn());
vi.mock("@/actions/applications", () => ({ submitApplication }));

import { AdoptionForm } from "@/components/features/adoptions/AdoptionForm";
import { translations } from "@/lib/i18n/translations";
import { makePet, renderWithLanguage } from "./support/render";

/**
 * Tier 4: sixteen of the wizard's keys were in neither dictionary, so a Malay applicant read the
 * identification field and the Next button in English (#125).
 */
describe("the adoption wizard in Malay", () => {
  it("labels the identification field and the Next button in Malay", () => {
    const pet = makePet({ name: "Bella" });
    renderWithLanguage(<AdoptionForm selectedPet={pet} allPets={[pet]} open onOpenChange={vi.fn()} />, {
      language: "ms",
    });

    const { adoptionForm, common } = translations.ms;
    expect(screen.getByLabelText(adoptionForm.identificationLabel)).toBeInTheDocument();
    expect(screen.getByText(adoptionForm.identificationHint)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: common.next })).toBeInTheDocument();

    expect(screen.queryByLabelText(translations.en.adoptionForm.identificationLabel)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: translations.en.common.next })).not.toBeInTheDocument();
  });
});
