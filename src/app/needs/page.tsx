import { Metadata } from "next";
import {
  getServerRehabNeedsAsync,
  getServerRehabCategories,
} from "@/lib/server/rehabNeedsCatalog";
import { RehabNeedsSection } from "@/components/features/needs/RehabNeedsSection";
import { NeedsPageHeader } from "@/components/features/needs/NeedsPageHeader";
import { PageShell, Section } from "@/components/layout/Section";

export const metadata: Metadata = {
  title: "Rehabilitation House Needs & Wishlist | Hope for Strays",
  description:
    "Direct supply and equipment wishlist for recovering rescues at the Hope for Strays sanctuary in Petaling Jaya. Urgent medical feeds, F10 disinfectant, recovery cages, and TNRM traps.",
};

export default async function NeedsPage() {
  const initialNeeds = await getServerRehabNeedsAsync();
  // Only populated categories are returned so the filter strip never offers an empty tab.
  const initialNeedCategories = getServerRehabCategories();

  return (
    <PageShell>
      <NeedsPageHeader />
      <Section spacing="compact">
        <RehabNeedsSection
          initialNeeds={initialNeeds}
          initialCategories={initialNeedCategories}
        />
      </Section>
    </PageShell>
  );
}
