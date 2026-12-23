import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageShell, Section } from "@/components/layout/Section";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { SHELTER_WHATSAPP_DISPLAY, SHELTER_WHATSAPP_URL } from "@/lib/domain/shelterIdentity";

export const metadata: Metadata = {
  title: "Privacy Notice (PDPA) | Hope for Strays",
  description:
    "Personal Data Protection Act 2010 (PDPA) Notice and data privacy policy of Hope for Strays animal rescue organisation in Petaling Jaya, Selangor.",
};

export default function PrivacyPolicyPage() {
  return (
    <PageShell>
      <PageHeader
        width="narrow"
        title="Personal Data Protection & Privacy Notice"
        subtitle="Last Updated: December 2026 • Hope for Strays"
        action={
          <Link
            href="/"
            className={buttonVariants({
              variant: "ghost",
              size: "sm",
              className: "gap-1.5 text-muted-foreground hover:text-foreground",
            })}
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to Home
          </Link>
        }
      />

      <Section width="narrow" spacing="compact">
        <Card>
          <CardContent className="space-y-8 text-sm leading-relaxed text-foreground/90">
            <section className="space-y-3">
              <h2 className="font-heading text-xl font-bold text-foreground">1. Introduction & Statutory Scope</h2>
              <p>
                Hope for Strays (&ldquo;the Society&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is committed to safeguarding personal data in accordance with the Malaysian Personal Data Protection Act 2010 (&ldquo;PDPA&rdquo;). This Privacy Notice explains how we collect, process, manage, and protect the personal data of adopters, donors, volunteers, foster carers, and website visitors.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-xl font-bold text-foreground">2. Personal Data We Collect</h2>
              <p>We may collect and process personal data that you provide directly, including:</p>
              <ul className="list-disc list-inside space-y-1.5 pl-2 text-muted-foreground">
                <li><strong>Adoption & Foster Applicants:</strong> Full name, Malaysian NRIC / Passport number, residential address, telephone number, email, housing type, landlord consent records, and household pet history.</li>
                <li><strong>Donors & Sponsors:</strong> Donor name, email address, contact number, payment transaction references, and, if you provide it, your NRIC / Passport / SSM number.</li>
                <li><strong>Volunteers & Visitors:</strong> Name, contact information, emergency contacts, availability schedules, and sanctuary sign-in logs.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-xl font-bold text-foreground">3. Purpose of Processing Personal Data</h2>
              <p>Your personal data is processed strictly for legitimate non-profit shelter operations, including:</p>
              <ul className="list-disc list-inside space-y-1.5 pl-2 text-muted-foreground">
                <li>Assessing adoption and temporary foster care applications for animal welfare and premises safety.</li>
                <li>Recording donations and sending donation confirmations.</li>
                <li>Scheduling adoption meet-and-greets, home checks, and veterinary follow-up consultations.</li>
                <li>Contacting people who apply to volunteer, and arranging when they can help.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-xl font-bold text-foreground">4. Disclosure & Data Protection</h2>
              <p>
                We maintain strict confidentiality. We do not sell, rent, or lease personal information to third-party commercial entities. Personal data is disclosed only to authorized shelter coordinators, appointed veterinary surgeons for microchip registration, or regulatory authorities where legally required.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-xl font-bold text-foreground">5. Data Retention & Access Rights</h2>
              <p>
                We remove volunteer applications from our website about one month after we receive them. Emails and backup copies may be kept longer. If you join us, we keep your contact details while you volunteer. You can ask us to remove your application sooner.
              </p>
              <p>
                Under the PDPA 2010, you have the right to request access to, correct, or limit the processing of your personal data. Data access enquiries can be sent to us on WhatsApp at <a href={SHELTER_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-foreground underline">{SHELTER_WHATSAPP_DISPLAY}</a> or by post to No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor.
              </p>
            </section>
          </CardContent>
        </Card>
      </Section>
    </PageShell>
  );
}
