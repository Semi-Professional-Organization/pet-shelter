import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/actions/rehabNeeds", () => ({
  getRehabNeedsAction: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

import { GetInvolvedView } from "@/components/features/get-involved/GetInvolvedView";
import { RehabNeedsSection } from "@/components/features/needs/RehabNeedsSection";
import { BulletinsPageIntro } from "@/components/features/bulletins/BulletinsPageIntro";
import { translations } from "@/lib/i18n/translations";
import type { RehabNeed } from "@/types/rehab";
import { renderWithLanguage, setupUser } from "./support/render";

const sampleNeed: RehabNeed = {
  id: "need-1",
  name: "F10 Veterinary Disinfectant",
  nameMs: "Disinfektan Veterinar F10",
  category: "MEDICAL",
  description: "Hospital-grade disinfectant for recovery enclosures.",
  descriptionMs: "Disinfektan gred hospital untuk kandang pemulihan.",
  quantityNeeded: "4 bottles",
  estimatedCostMYR: 240,
  urgencyLevel: "Critical",
  brand: "F10SC",
  shopeeLink: "https://example.com/shopee",
};

describe("GetInvolvedView", () => {
  it.each(["en", "ms"] as const)("renders bilingual heading, sections, and no nested main in %s", (language) => {
    renderWithLanguage(<GetInvolvedView volunteerFormUrl="" />, { language });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      language === "en" ? "Get Involved" : "Sertai Kami"
    );
    expect(screen.getByTestId("volunteer-form-unconfigured")).toBeInTheDocument();
    expect(screen.getByTestId("volunteer-whatsapp-cta")).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it("shows the Google Form link when configured", () => {
    renderWithLanguage(
      <GetInvolvedView volunteerFormUrl="https://forms.gle/example123" />,
      { language: "en" }
    );

    expect(screen.getByTestId("volunteer-apply-cta")).toHaveAttribute(
      "href",
      "https://forms.gle/example123"
    );
    expect(screen.queryByTestId("volunteer-form-unconfigured")).not.toBeInTheDocument();
  });
});

describe("RehabNeedsSection", () => {
  it("labels the search input, exposes category pressed states, and renders AA price contrast", async () => {
    const user = setupUser();
    const { container } = renderWithLanguage(
      <RehabNeedsSection
        initialNeeds={[sampleNeed]}
        initialCategories={[
          {
            category: "MEDICAL",
            labelEn: "Medical Supplies",
            labelMs: "Bekalan Perubatan",
          },
        ]}
      />,
      { language: "en" }
    );

    expect(screen.getByLabelText("Search wishlist items")).toBeInTheDocument();
    const price = screen.getByText("RM 240");
    expect(price.className).toContain("text-success-text");
    expect(price.className).not.toContain("text-success-accent");
    expect(container.querySelector(".animate-bounce")).toBeNull();

    const allTab = screen.getByRole("button", { name: "All Wishlist Items" });
    expect(allTab).toHaveAttribute("aria-pressed", "true");

    const medicalTab = screen.getByRole("button", { name: "Medical Supplies" });
    await user.click(medicalTab);
    expect(medicalTab).toHaveAttribute("aria-pressed", "true");
    expect(allTab).toHaveAttribute("aria-pressed", "false");
  });

  it("uses the Malay item name in the Shopee link label when BM is active", () => {
    renderWithLanguage(
      <RehabNeedsSection
        initialNeeds={[sampleNeed]}
        initialCategories={[
          {
            category: "MEDICAL",
            labelEn: "Medical Supplies",
            labelMs: "Bekalan Perubatan",
          },
        ]}
      />,
      { language: "ms" }
    );

    expect(
      screen.getByRole("link", { name: `Cari ${sampleNeed.nameMs} di Shopee` })
    ).toHaveAttribute("href", sampleNeed.shopeeLink);
  });
});

describe("BulletinsPageIntro", () => {
  it.each(["en", "ms"] as const)("renders the dictionary H1 in %s", (language) => {
    renderWithLanguage(<BulletinsPageIntro />, { language });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      translations[language].bulletins.title
    );
  });
});
