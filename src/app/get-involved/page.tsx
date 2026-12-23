// Read through the repository, not @/actions/settings, to avoid exposing a POST endpoint here.
import { getServerSettingsAsync } from "@/lib/server/settingsRepository";
import { isUsableFormUrl } from "@/lib/volunteerFormUrl";
import { SHELTER_WHATSAPP_URL } from "@/lib/domain/shelterIdentity";
import { Metadata } from "next";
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

export const metadata: Metadata = {
  title: "Get Involved — Volunteer, Corporate CSR & Partnerships | Hope for Strays",
  description:
    "Help the cats and dogs at the Hope for Strays sanctuary: volunteer in the cat or dog area or at an occasional project day, bring your company or club for a CSR day, or partner with us as a clinic or university.",
};

export const dynamic = "force-dynamic";

function WhatsAppLink({ text, label, testId }: { text: string; label: string; testId?: string }) {
  return (
    <a
      href={`${SHELTER_WHATSAPP_URL}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      className={buttonVariants({ variant: "outline", className: "gap-2 bg-work-panel" })}
    >
      <MessageCircle className="size-4 tone-success tone-ink" aria-hidden="true" />
      {label}
    </a>
  );
}

export default async function GetInvolvedPage() {
  const settings = await getServerSettingsAsync();
  const rawFormUrl = settings.volunteerFormUrl ?? "";
  const volunteerFormUrl = isUsableFormUrl(rawFormUrl) ? rawFormUrl : "";

  return (
    <PageShell>
      <PageHeader
        title="Get Involved"
        subtitle="Our cats and dogs are cared for by community hands. Volunteer with us, bring your company or club for a CSR day, or partner with us."
      />

      <Section id="volunteer" className="scroll-mt-24">
        <div className="space-y-10">
          <SectionHeader
            title="Volunteer"
            subtitle="Help care for the cats and dogs at our sanctuary through regular sessions."
          />

          <SectionGroup label="Regular sessions — cleaning and feeding; choose the cat area, the dog area, or both">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <IconTile>
                    <Cat aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">Cat Area</CardTitle>
                  <CardDescription>
                    Clean litter, bedding and bowls, then prepare meals and refill water for the cats.
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <IconTile>
                    <Dog aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">Dog Area</CardTitle>
                  <CardDescription>
                    Clean kennels, bedding and bowls, then prepare meals and refill water for the dogs.
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          </SectionGroup>

          <SectionGroup label="Occasional events — project days, no routine commitment">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <IconTile>
                    <Paintbrush aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">Painting & Repairs</CardTitle>
                  <CardDescription>
                    Repaint kennels and fences and fix up the sanctuary.
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <IconTile>
                    <Hammer aria-hidden="true" />
                  </IconTile>
                  <CardTitle as="h3">Building Projects</CardTitle>
                  <CardDescription>
                    Build dog playhouses and other things the animals need.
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
                  className={buttonVariants({ className: "gap-2" })}
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Apply to Volunteer (Google Form)
                </a>
              ) : (
                <p
                  data-testid="volunteer-form-unconfigured"
                  className="rounded-card border border-dashed border-border bg-work-panel px-4 py-3 text-sm text-muted-foreground"
                >
                  Our online application form is being set up. In the meantime, message
                  our coordinator on WhatsApp.
                </p>
              )}

              <WhatsAppLink
                text="Hi Hope for Strays, I would like to volunteer."
                label="WhatsApp Volunteer Coordinator"
                testId="volunteer-whatsapp-cta"
              />
            </div>

            {volunteerFormUrl && (
              <p className="text-xs text-muted-foreground">
                Minimum age 18. The form opens in a new tab and is hosted on Google Forms.
              </p>
            )}
          </div>
        </div>
      </Section>

      <Section id="corporate" className="scroll-mt-24">
        <div className="space-y-10">
          <SectionHeader
            title="Corporate CSR & Partnerships"
            subtitle="Companies, university clubs, veterinary clinics and other organisations can collaborate with or support our work."
          />

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <IconTile>
                  <Users aria-hidden="true" />
                </IconTile>
                <CardTitle as="h3">Group Volunteer Days</CardTitle>
                <CardDescription>
                  Bring your team for a project day at the sanctuary, including painting, repairs, and building for the animals.
                </CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <IconTile>
                  <Building2 aria-hidden="true" />
                </IconTile>
                <CardTitle as="h3">Company Sponsorship</CardTitle>
                <CardDescription>
                  Sponsor a monthly TNRM sterilisation drive or an equipment upgrade.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="border-t border-border pt-4">
                  <p className="flex items-start gap-2 text-sm font-medium text-foreground/90">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary-ink"
                      aria-hidden="true"
                    />
                    Brand logo credited in the shelter bulletin
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <WhatsAppLink
              text="Hi Hope for Strays, we would like more information about collaboration and partnership opportunities."
              label="Contact for More Information"
            />
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
