import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/actions/rehabNeeds", () => ({
  getRehabNeedsAction: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));
vi.mock("@/actions/volunteers", () => ({ submitVolunteerApplicationAction: vi.fn() }));

import PrivacyPolicyPage from "@/app/privacy/page";
import { GetInvolvedView } from "@/components/features/get-involved/GetInvolvedView";
import { RehabNeedsSection } from "@/components/features/needs/RehabNeedsSection";
import { BulletinsPageIntro } from "@/components/features/bulletins/BulletinsPageIntro";
import { SHELTER_WHATSAPP_DISPLAY, SHELTER_WHATSAPP_URL } from "@/lib/domain/shelterIdentity";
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
    const { container } = renderWithLanguage(<GetInvolvedView />, { language });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      language === "en" ? "Get Involved" : "Sertai Kami"
    );
    const apply = language === "en" ? "Apply to volunteer" : "Mohon jadi sukarelawan";
    expect(screen.getByRole("heading", { level: 3, name: apply })).toBeInTheDocument();
    const target = screen.getByRole("link", { name: apply }).getAttribute("href")!;
    expect(container.querySelector(`${target} form`)).not.toBeNull();
    expect(screen.getByTestId("volunteer-whatsapp-cta")).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });
});

describe("the privacy notice", () => {
  it("sends people to WhatsApp, not to the email address nobody reads", () => {
    const { container } = renderWithLanguage(<PrivacyPolicyPage />);

    expect(screen.getByRole("link", { name: SHELTER_WHATSAPP_DISPLAY })).toHaveAttribute(
      "href",
      SHELTER_WHATSAPP_URL
    );
    expect(container.innerHTML).not.toContain("hopeforstrays.org");
  });

  it("says why volunteers' details are kept and for how long", () => {
    renderWithLanguage(<PrivacyPolicyPage />);

    expect(screen.getByText(/Contacting people who apply to volunteer/)).toBeInTheDocument();
    expect(screen.getByText(/remove volunteer applications from our website about one month/)).toBeInTheDocument();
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
