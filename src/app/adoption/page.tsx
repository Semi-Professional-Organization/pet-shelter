import { Metadata } from "next";
import { AdoptOrFosterIntro, AdoptOrFosterApply } from "@/components/features/adoptions/AdoptOrFoster";
import { HomeProcessSection } from "@/components/layout/HomeSections";
import { PageShell } from "@/components/layout/Section";

export const metadata: Metadata = {
  title: "Adopt or Foster | Hope for Strays",
  description:
    "Adopt a rescue for life, or foster one that is still building confidence around people. Both are free and follow the same three steps at Hope for Strays.",
};

export default function AdoptionPage() {
  return (
    <PageShell>
      <AdoptOrFosterIntro />
      <HomeProcessSection />
      <AdoptOrFosterApply />
    </PageShell>
  );
}
