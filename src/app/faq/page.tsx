import { Metadata } from "next";

import { FaqBrowser } from "@/components/features/faq/FaqBrowser";
import { PageHeader, PageShell, Section } from "@/components/layout/Section";
import {
  getServerFaqCategoriesAsync,
  getServerFaqsAsync,
} from "@/lib/server/faqRepository";
import { faqsForSponsorship } from "@/lib/domain/faq";
import { isSponsorshipEnabled } from "@/lib/sponsorshipFlag";

export function generateMetadata(): Metadata {
  return {
    title: "Frequently Asked Questions | Hope for Strays (Petaling Jaya)",
    description: isSponsorshipEnabled()
      ? "Answers on TNRM and community animals, adoption fees and home visits, sponsorship, volunteering, and visiting our Petaling Jaya sanctuary."
      : "Answers on TNRM and community animals, adoption fees and home visits, donations, volunteering, and visiting our Petaling Jaya sanctuary.",
  };
}

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const [allFaqs, allCategories] = await Promise.all([
    getServerFaqsAsync(),
    getServerFaqCategoriesAsync(),
  ]);
  const sponsorshipEnabled = isSponsorshipEnabled();
  const { items: faqs, categories } = faqsForSponsorship(
    allFaqs,
    allCategories,
    sponsorshipEnabled
  );

  return (
    <PageShell>
      <PageHeader
        title="Frequently Asked Questions"
        subtitle={
          sponsorshipEnabled
            ? "Everything adopters, volunteers, sponsors and neighbours ask us most, covering TNRM and community animals, adoption and fostering, donations and sponsorship, and how to find us in Petaling Jaya."
            : "Everything adopters, volunteers, donors and neighbours ask us most, covering TNRM and community animals, adoption and fostering, donations, and how to find us in Petaling Jaya."
        }
      />
      <Section id="faq" spacing="compact">
        <FaqBrowser faqs={faqs} categories={categories} />
      </Section>
    </PageShell>
  );
}
