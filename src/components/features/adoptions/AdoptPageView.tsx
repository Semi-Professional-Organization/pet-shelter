"use client";

import Link from "next/link";
import { PageHeader, PageShell, Section } from "@/components/layout/Section";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { Card, CardContent } from "@/components/ui/card";
import type { Pet } from "@/types/pet";
import { AdoptionPageForm } from "./AdoptionPageForm";

export function AdoptPageView({ selectedPet, pets }: { selectedPet: Pet | null; pets: Pet[] }) {
  const { isMs } = useLanguage();
  const title = selectedPet
    ? `${isMs ? "Adopsi" : "Adopt"} ${selectedPet.name}`
    : isMs
      ? "Permohonan Adopsi"
      : "Adoption Application";

  return (
    <PageShell>
      <PageHeader
        width="narrow"
        title={title}
        subtitle={
          isMs
            ? "Empat langkah ringkas, kira-kira lima minit. Penyelaras sukarelawan kami di Petaling Jaya menyemak setiap permohonan dan menghubungi anda dalam tempoh 1–2 hari bekerja."
            : "Four short steps, about five minutes. Our volunteer coordinators in Petaling Jaya review every application and follow up within 1–2 business days."
        }
      />

      <Section width="narrow" spacing="compact">
        <Card>
          <CardContent>
            {pets.length > 0 ? (
              <AdoptionPageForm selectedPet={selectedPet} allPets={pets} />
            ) : (
              <div className="space-y-3 py-10 text-center">
                <p className="text-sm font-semibold text-foreground">
                  {isMs
                    ? "Tiada haiwan disenaraikan untuk adopsi buat masa ini."
                    : "No animals are listed for adoption right now."}
                </p>
                <p className="text-sm text-muted-foreground">
                  {isMs ? "Sila semak semula " : "Please check the "}
                  <Link href="/pets" className="font-semibold underline underline-offset-2">
                    {isMs ? "direktori adopsi" : "adoption directory"}
                  </Link>
                  {isMs ? " tidak lama lagi." : " again shortly."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <p className="mt-8 text-sm text-muted-foreground">
          {isMs ? "Sudah memohon?" : "Already applied?"}{" "}
          <Link
            href="/applications/track"
            className="font-semibold text-foreground underline underline-offset-2"
          >
            {isMs ? "Jejaki permohonan anda" : "Track your application"}
          </Link>
          .
        </p>
      </Section>
    </PageShell>
  );
}
