"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, HeartHandshake, Receipt } from "lucide-react";
import { PageHeader, PageShell, Section, SectionHeader } from "@/components/layout/Section";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { TransparencySnapshot, formatLongDate, formatMYR } from "@/lib/domain/transparency";
import { ExpenseAllocationChart } from "./ExpenseAllocationChart";
import { ImpactStatHighlights } from "./ImpactStatHighlights";
import { RecentPurchasesFeed } from "./RecentPurchasesFeed";
import { FinancialReportsTable } from "./FinancialReportsTable";

/**
 * "Where Your Money Goes" — the public accountability page.
 *
 * Presentational only: the snapshot is fetched on the server and handed down,
 * so the allocation percentages the reader sees are the same derived figures
 * the donate page and the admin editor read.
 */
/**
 * States the provenance of the figures whenever they are not real ledger rows.
 *
 * A transparency page must never let a reader mistake development sample data,
 * or a failed read, for verified spending — so this is rendered above
 * everything else rather than tucked away.
 */
function LedgerSourceNotice({ source }: { source: TransparencySnapshot["source"] }) {
  const { isMs } = useLanguage();

  if (source === "database") return null;

  const isSample = source === "sample";

  return (
    <div
      role="status"
      className="border-b border-warning-border bg-warning-surface px-6 py-3 text-center text-xs font-semibold text-warning-text"
    >
      <span className="inline-flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {isSample
          ? isMs
            ? "Data contoh pembangunan — angka di halaman ini bukan rekod perbelanjaan sebenar."
            : "Development sample data — the figures on this page are not real spending records."
          : isMs
            ? "Lejar kewangan tidak dapat dimuatkan buat masa ini. Sila cuba sebentar lagi."
            : "The financial ledger could not be loaded right now. Please check back shortly."}
      </span>
    </div>
  );
}

export function TransparencyPageView({ snapshot }: { snapshot: TransparencySnapshot }) {
  const { isMs } = useLanguage();
  const hasLedger = snapshot.totalSen > 0;

  return (
    <PageShell>
      <LedgerSourceNotice source={snapshot.source} />

      <PageHeader
        title={isMs ? "Ke Mana Wang Anda Pergi" : "Where Your Money Goes"}
        subtitle={
          isMs
            ? "Setiap peratusan pada halaman ini dikira terus daripada lejar perbelanjaan kami yang disahkan — bukan angka anggaran. Semak setiap resit, muat turun setiap penyata teraudit, dan lihat sendiri ke mana setiap ringgit disalurkan."
            : "Every percentage on this page is computed directly from our verified expense ledger — not an estimate. Inspect every receipt, download every audited statement, and see exactly where each ringgit goes."
        }
      >
        {snapshot.lastExpenseDate && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Receipt className="size-4 text-primary-ink" aria-hidden="true" />
            {isMs ? "Dikemas kini" : "Updated"} {formatLongDate(snapshot.lastExpenseDate, isMs)}
          </p>
        )}
      </PageHeader>

      {/* Impact highlights */}
      <Section spacing="compact">
        <div className="space-y-10">
          <SectionHeader
            eyebrow={isMs ? "Impak Terkini" : "Measured Impact"}
            title={isMs ? "Apa Yang Sumbangan Anda Capai" : "What Your Giving Achieved"}
          />
          <ImpactStatHighlights stats={snapshot.impactStats} />
        </div>
      </Section>

      {/* Expense allocation */}
      <Section id="allocation" spacing="compact">
        <div className="space-y-10">
          <SectionHeader
            eyebrow={isMs ? "Pecahan Perbelanjaan" : "Expense Breakdown"}
            title={
              isMs ? "Bagaimana Setiap Ringgit Diperuntukkan" : "How Every Ringgit Is Allocated"
            }
            subtitle={
              hasLedger
                ? isMs
                  ? `Peratusan di bawah dijumlahkan daripada ${formatMYR(snapshot.totalSen)} perbelanjaan yang disahkan dan direkodkan dalam lejar awam kami. Angka ini berubah secara automatik apabila perbelanjaan baharu direkodkan.`
                  : `The shares below are summed from ${formatMYR(snapshot.totalSen)} of verified expenses recorded in our public ledger. They move automatically as new spending is recorded — nobody types a percentage.`
                : snapshot.source === "unavailable"
                  ? isMs
                    ? "Angka tidak dapat dimuatkan daripada lejar buat masa ini. Ini bukan bermakna tiada perbelanjaan direkodkan."
                    : "The figures could not be loaded from the ledger right now. That does not mean no spending was recorded."
                  : isMs
                    ? "Setiap peratusan di halaman ini dikira terus daripada lejar perbelanjaan kami. Tiada perbelanjaan diterbitkan lagi untuk tempoh ini."
                    : "Every share on this page is computed directly from our expense ledger. No spending has been published for this period yet."
            }
          />

          <ExpenseAllocationChart allocation={snapshot.allocation} totalSen={snapshot.totalSen} />
        </div>
      </Section>

      {/* Recent verified purchases */}
      <Section spacing="compact">
        <div className="space-y-10">
          <SectionHeader
            eyebrow={isMs ? "Lejar Awam" : "Public Ledger"}
            title={isMs ? "Perbelanjaan Terkini Yang Disahkan" : "Recent Verified Purchases"}
            subtitle={
              isMs
                ? "Setiap baris memaparkan rujukan invois klinik atau pembekal. Hubungi kami untuk memeriksa mana-mana resit asal."
                : "Each entry carries its clinic or supplier invoice reference. Contact us to inspect any original receipt."
            }
          />

          <RecentPurchasesFeed
            items={snapshot.expenses}
            hasMore={snapshot.hasMoreExpenses}
            totalCount={snapshot.expenseCount}
          />
        </div>
      </Section>

      {/* Audit & spending reports */}
      <Section spacing="compact">
        <div className="space-y-10">
          <SectionHeader
            eyebrow={isMs ? "Akauntabiliti" : "Accountability"}
            title={
              isMs ? "Laporan Audit & Perbelanjaan Tahunan" : "Annual Audit & Spending Reports"
            }
            subtitle={
              isMs
                ? "Laporan perbelanjaan dan penyata tahunan yang kami terbitkan untuk penyokong."
                : "Spending reports and annual statements we publish for supporters."
            }
          />

          <FinancialReportsTable reports={snapshot.reports} />
        </div>
      </Section>

      {/* Closing CTA */}
      <Section spacing="compact">
        <Card>
          <CardContent className="mx-auto max-w-3xl space-y-4 text-center">
            <HeartHandshake className="mx-auto size-8 text-primary-ink" aria-hidden="true" />
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {isMs
                ? "Sumbangan Anda Muncul Dalam Lejar Ini"
                : "Your Donation Shows Up In This Ledger"}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              {isMs
                ? "Perbelanjaan yang dibiayai oleh sumbangan anda disenaraikan di halaman ini."
                : "The spending your contribution funds is listed on this page."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link href="/donate" className={buttonVariants({ size: "lg" })}>
                {isMs ? "Menderma Sekarang" : "Donate Now"}
                <ArrowRight className="size-4" />
              </Link>
              <Link href="/pets" className={buttonVariants({ variant: "outline", size: "lg" })}>
                {isMs ? "Lihat Haiwan Kami" : "Meet Our Animals"}
              </Link>
            </div>
          </CardContent>
        </Card>
      </Section>
    </PageShell>
  );
}
