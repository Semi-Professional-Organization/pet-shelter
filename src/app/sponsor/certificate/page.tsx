import { Metadata } from "next";
import { isSponsorshipEnabled } from "@/lib/sponsorshipFlag";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSponsorCertificate, getSponsorContext } from "@/lib/domain/sponsorAccess";
import { buttonVariants } from "@/components/ui/button";
import { SponsorCertificate, UpgradeNudge } from "@/components/features/sponsors";

const SPONSOR_METADATA: Metadata = {
  title: "Sponsorship e-Certificate | Hope for Strays",
  description: "Your annual Hope for Strays sponsorship certificate.",
  robots: { index: false, follow: false },
};

/**
 * Rendered per request, so the sponsorship flag is read when the page is asked for. With the flag
 * off at build time the `notFound()` below would otherwise be prerendered, and the 404 would
 * outlive turning the flag back on until the next build. With it on, the session read makes the
 * page dynamic anyway.
 */
export const dynamic = "force-dynamic";

/** Sponsorship off: no sponsor title or description reaches the 404 page's head. */
export function generateMetadata(): Metadata {
  return isSponsorshipEnabled() ? SPONSOR_METADATA : {};
}

/**
 * The annual sponsorship e-Certificate.
 *
 * `getSponsorCertificate` returns `null` below Silver, so an under-tier sponsor's request
 * never produces a certificate to render — the gate is the absence of the artefact, not a
 * hidden element.
 */
export default async function SponsorCertificatePage() {
  if (!isSponsorshipEnabled()) notFound();

  // The dashboard's own test, through the same per-request read: a sponsor session with a
  // sponsor record behind it. On the cookie alone, a sponsor whose record is gone was
  // shown this page, empty, while the dashboard and the sign-in page sent them to sign in.
  // An outage fails here as it does on the dashboard; only the sign-in form answers one
  // as "signed out".
  const context = await getSponsorContext();
  if (!context) {
    redirect("/sponsor/login");
  }

  const certificate = await getSponsorCertificate();
  const currentTier = context.tier;

  return (
    <section className="w-full px-6 py-12 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-4xl space-y-8">
        <Link
          href="/sponsor/dashboard"
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "gap-2 print:hidden",
          })}
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to dashboard
        </Link>

        {certificate ? (
          <SponsorCertificate data={certificate} />
        ) : (
          <UpgradeNudge
            requiredTier="SILVER"
            currentTier={currentTier}
            perkDescription="annual downloadable e-Certificate"
            perkDescriptionMs="e-Sijil tahunan yang boleh dimuat turun"
          />
        )}
      </div>
    </section>
  );
}
