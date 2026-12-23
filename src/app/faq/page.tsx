import { Metadata } from "next";

import { FaqBrowser } from "@/components/features/faq/FaqBrowser";
import { PageHeader, PageShell, Section } from "@/components/layout/Section";
import {
  getServerFaqCategoriesAsync,
  getServerFaqsAsync,
} from "@/lib/server/faqRepository";

export const metadata: Metadata = {
  title: "Frequently Asked Questions | Hope for Strays (Petaling Jaya)",
  description:
    "Answers on TNRM and community animals, adoption fees and home visits, sponsorship, volunteering, and visiting our Petaling Jaya sanctuary.",
};

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const [faqs, categories] = await Promise.all([
    getServerFaqsAsync(),
    getServerFaqCategoriesAsync(),
  ]);

  return (
    <PageShell>
      <PageHeader
        title="Frequently Asked Questions"
        subtitle="Everything adopters, volunteers, sponsors and neighbours ask us most, covering TNRM and community animals, adoption and fostering, donations and sponsorship, and how to find us in Petaling Jaya."
      />
      <Section id="faq" spacing="compact">
        <FaqBrowser faqs={faqs} categories={categories} />
      </Section>
    </PageShell>
  );
}
