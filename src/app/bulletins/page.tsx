import { Metadata } from "next";
import { BulletinFeed } from "@/components/features/bulletins/BulletinFeed";
import { BulletinsPageIntro } from "@/components/features/bulletins/BulletinsPageIntro";
import { PageShell, Section } from "@/components/layout/Section";
import { getPublicBulletins } from "@/lib/server/bulletinRepository";

export const metadata: Metadata = {
  title: "Shelter Bulletins | Hope for Strays (Petaling Jaya)",
  description:
    "Stay updated on shelter clinics, urgent foster needs, volunteer events, and rescue stories from Hope for Strays in Petaling Jaya, Selangor.",
};

export const revalidate = 300;

export default async function BulletinsPage() {
  const bulletins = await getPublicBulletins("all");

  return (
    <PageShell>
      <BulletinsPageIntro />
      <Section spacing="compact">
        <BulletinFeed bulletins={bulletins} titleKey="bulletins.allNoticesTitle" />
      </Section>
    </PageShell>
  );
}
