"use client";

import { SHELTER_WHATSAPP_URL } from "@/lib/domain/shelterIdentity";
import {
  Building2,
  Cat,
  CheckCircle2,
  Dog,
  ExternalLink,
  Hammer,
  MessageCircle,
  Paintbrush,
  Users,
} from "lucide-react";
import {
  PageHeader,
  PageShell,
  Section,
  SectionGroup,
  SectionHeader,
} from "@/components/layout/Section";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/LanguageProvider";

function WhatsAppLink({ text, label, testId }: { text: string; label: string; testId?: string }) {
  return (
    <a
      href={`${SHELTER_WHATSAPP_URL}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "gap-2 bg-work-panel dark:bg-work-panel"
      )}
    >
      <MessageCircle className="size-4 tone-success tone-ink" aria-hidden="true" />
      {label}
    </a>
  );
}

export function GetInvolvedView({ volunteerFormUrl }: { volunteerFormUrl: string }) {
  const { isMs } = useLanguage();

  return (
    <PageShell>
      <PageHeader
        title={isMs ? "Sertai Kami" : "Get Involved"}
        subtitle={
          isMs
            ? "Kucing dan anjing kami dijaga oleh tangan komuniti. Jadi sukarelawan, bawa syarikat atau kelab anda untuk hari CSR, atau jalin kerjasama bersama kami."
            : "Our cats and dogs are cared for by community hands. Volunteer with us, bring your company or club for a CSR day, or partner with us."
        }
      />

      <Section id="volunteer" className="scroll-mt-24">
        <div className="space-y-10">
          <SectionHeader
            title={isMs ? "Sukarelawan" : "Volunteer"}
            subtitle={
              isMs
                ? "Bantu menjaga kucing dan anjing di santuari kami melalui sesi berkala."
                : "Help care for the cats and dogs at our sanctuary through regular sessions."
            }
          />

          <SectionGroup
            label={
              isMs
                ? "Sesi berkala untuk pembersihan dan pemakanan; pilih kawasan kucing, anjing, atau kedua-duanya"
                : "Regular sessions for cleaning and feeding; choose the cat area, the dog area, or both"
            }
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <IconTile>
                    <Cat aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">{isMs ? "Kawasan Kucing" : "Cat Area"}</CardTitle>
                  <CardDescription>
                    {isMs
                      ? "Bersihkan bekas pasir, alas tidur dan mangkuk, kemudian sediakan makanan dan isi semula air untuk kucing."
                      : "Clean litter, bedding and bowls, then prepare meals and refill water for the cats."}
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <IconTile>
                    <Dog aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">{isMs ? "Kawasan Anjing" : "Dog Area"}</CardTitle>
                  <CardDescription>
                    {isMs
                      ? "Bersihkan kandang, alas tidur dan mangkuk, kemudian sediakan makanan dan isi semula air untuk anjing."
                      : "Clean kennels, bedding and bowls, then prepare meals and refill water for the dogs."}
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          </SectionGroup>

          <SectionGroup
            label={
              isMs
                ? "Acara sekali-sekala pada hari projek, tanpa komitmen rutin"
                : "Occasional events on project days, with no routine commitment"
            }
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <IconTile>
                    <Paintbrush aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">
                    {isMs ? "Mengecat & Pembaikan" : "Painting & Repairs"}
                  </CardTitle>
                  <CardDescription>
                    {isMs
                      ? "Cat semula kandang dan pagar serta baik pulih kemudahan santuari."
                      : "Repaint kennels and fences and fix up the sanctuary."}
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <IconTile>
                    <Hammer aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">
                    {isMs ? "Projek Pembinaan" : "Building Projects"}
                  </CardTitle>
                  <CardDescription>
                    {isMs
                      ? "Bina rumah permainan anjing dan kelengkapan lain yang diperlukan haiwan."
                      : "Build dog playhouses and other things the animals need."}
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          </SectionGroup>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {volunteerFormUrl ? (
                <a
                  href={volunteerFormUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="volunteer-apply-cta"
                  className={cn(buttonVariants(), "gap-2")}
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  {isMs
                    ? "Mohon Jadi Sukarelawan (Google Form)"
                    : "Apply to Volunteer (Google Form)"}
                </a>
              ) : (
                <p
                  data-testid="volunteer-form-unconfigured"
                  className="rounded-card border border-dashed border-border bg-work-panel px-4 py-3 text-sm text-muted-foreground"
                >
                  {isMs
                    ? "Borang permohonan dalam talian kami sedang disediakan. Buat sementara waktu, mesej penyelaras kami melalui WhatsApp."
                    : "Our online application form is being set up. In the meantime, message our coordinator on WhatsApp."}
                </p>
              )}

              <WhatsAppLink
                text="Hi Hope for Strays, I would like to volunteer."
                label={
                  isMs ? "WhatsApp Penyelaras Sukarelawan" : "WhatsApp Volunteer Coordinator"
                }
                testId="volunteer-whatsapp-cta"
              />
            </div>

            {volunteerFormUrl && (
              <p className="text-xs text-muted-foreground">
                {isMs
                  ? "Umur minimum 18 tahun. Borang dibuka dalam tab baharu dan dihoskan di Google Forms."
                  : "Minimum age 18. The form opens in a new tab and is hosted on Google Forms."}
              </p>
            )}
          </div>
        </div>
      </Section>

      <Section id="corporate" className="scroll-mt-24">
        <div className="space-y-10">
          <SectionHeader
            title={isMs ? "CSR Korporat & Kerjasama" : "Corporate CSR & Partnerships"}
            subtitle={
              isMs
                ? "Syarikat, kelab universiti, klinik veterinar dan organisasi lain boleh bekerjasama atau menyokong usaha kami."
                : "Companies, university clubs, veterinary clinics and other organisations can collaborate with or support our work."
            }
          />

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <IconTile>
                  <Users aria-hidden="true" />
                </IconTile>
                <CardTitle as="h3">
                  {isMs ? "Hari Sukarelawan Berkumpulan" : "Group Volunteer Days"}
                </CardTitle>
                <CardDescription>
                  {isMs
                    ? "Bawa pasukan anda untuk hari projek di santuari, termasuk mengecat, membaik pulih dan membina kemudahan untuk haiwan."
                    : "Bring your team for a project day at the sanctuary, including painting, repairs, and building for the animals."}
                </CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <IconTile>
                  <Building2 aria-hidden="true" />
                </IconTile>
                <CardTitle as="h3">
                  {isMs ? "Tajaan Syarikat" : "Company Sponsorship"}
                </CardTitle>
                <CardDescription>
                  {isMs
                    ? "Taja kempen pemandulan TNRM bulanan atau naik taraf peralatan santuari."
                    : "Sponsor a monthly TNRM sterilisation drive or an equipment upgrade."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="border-t border-border pt-4">
                  <p className="flex items-start gap-2 text-sm font-medium text-foreground/90">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary-ink"
                      aria-hidden="true"
                    />
                    {isMs
                      ? "Logo jenama dikreditkan dalam buletin pusat perlindungan"
                      : "Brand logo credited in the shelter bulletin"}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <WhatsAppLink
              text="Hi Hope for Strays, we would like more information about collaboration and partnership opportunities."
              label={
                isMs ? "Hubungi untuk Maklumat Lanjut" : "Contact for More Information"
              }
            />
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
