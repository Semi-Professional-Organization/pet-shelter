import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { FaqBrowser } from "@/components/features/faq/FaqBrowser";
import { faqsForSponsorship } from "@/lib/domain/faq";
import type { FaqItem } from "@/types/faq";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: the "All Topics" headings read the same labels as the tabs, so the relabel
 * `faqsForSponsorship` applies while sponsorship is off (src/lib/sponsorshipFlag.ts) reaches
 * the heading as well as the tab.
 */
const faqs: FaqItem[] = [
  {
    id: "gift-1",
    category: "sponsorship",
    question: "Can I give by bank transfer?",
    questionMs: "Bolehkah saya menderma melalui pindahan bank?",
    answer: "Yes, quote your pledge reference.",
    answerMs: "Ya, nyatakan rujukan ikrar anda.",
  },
];
const categories = [
  { category: "sponsorship" as const, labelEn: "Sponsorship & Donations", labelMs: "Penajaan & Sumbangan" },
];

describe("FaqBrowser category headings", () => {
  it.each(["en", "ms"] as const)("show the relabelled category while sponsorship is off (%s)", (language) => {
    const off = faqsForSponsorship(faqs, categories, false);
    renderWithLanguage(<FaqBrowser faqs={off.items} categories={off.categories} />, { language });
    expect(screen.getByRole("heading", { level: 2, name: language === "en" ? "Donations" : "Sumbangan" })).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/sponsor|penaja|taja/i);
  });

  it("show the original label while sponsorship is on", () => {
    const on = faqsForSponsorship(faqs, categories, true);
    renderWithLanguage(<FaqBrowser faqs={on.items} categories={on.categories} />);
    expect(screen.getByRole("heading", { level: 2, name: "Sponsorship & Donations" })).toBeInTheDocument();
  });
});
