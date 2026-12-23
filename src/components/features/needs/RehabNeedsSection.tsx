"use client";

import { SHELTER_WHATSAPP_URL } from "@/lib/domain/shelterIdentity";
import React, { useState, useEffect, useTransition, useRef } from "react";
import { RehabNeed } from "@/types/rehab";
import { getRehabNeedsAction } from "@/actions/rehabNeeds";
import { useLanguage } from "@/components/providers/LanguageProvider";
import {
  HeartHandshake,
  Search,
  Package,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  MapPin,
  Clock,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";
import {
  ALL_CATEGORY_VALUE,
  CategoryTab,
  DerivedCategory,
  withAllTab,
  getRehabNeedCategoryLabel,
} from "@/lib/presentation/categoryTabs";

const ALL_NEEDS_TAB: CategoryTab = {
  value: ALL_CATEGORY_VALUE,
  labelEn: "All Wishlist Items",
  labelMs: "Semua Barangan Keperluan",
};

export function RehabNeedsSection({
  initialNeeds,
  initialCategories,
}: { initialNeeds?: RehabNeed[]; initialCategories?: DerivedCategory[] } = {}) {
  const { isMs } = useLanguage();
  const [needs, setNeeds] = useState<RehabNeed[]>(initialNeeds || []);
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORY_VALUE);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const isInitialMount = useRef(true);

  const categoryTabs = withAllTab(ALL_NEEDS_TAB, initialCategories);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (
        initialNeeds &&
        initialNeeds.length > 0 &&
        selectedCategory === ALL_CATEGORY_VALUE &&
        searchQuery.trim() === ""
      ) {
        return;
      }
    }

    const timer = setTimeout(() => {
      startTransition(async () => {
        const res = await getRehabNeedsAction({
          category: selectedCategory === ALL_CATEGORY_VALUE ? undefined : selectedCategory,
          search: searchQuery.trim() === "" ? undefined : searchQuery.trim(),
        });
        if (res.success && res.data) {
          setNeeds(res.data);
        }
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [selectedCategory, searchQuery, initialNeeds]);

  const handleCopySpec = (item: RehabNeed) => {
    const textToCopy = `${item.name} (${item.quantityNeeded}) - Hope for Strays Wishlist\nBrand: ${item.brand || "Any veterinary/hospital approved brand"}\nDeliver to: No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor`;
    navigator.clipboard.writeText(textToCopy);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const getUrgencyBadge = (level: string) => {
    const norm = level.toLowerCase();
    if (norm === "critical") {
      return (
        <span className="tone-chip tone-chip-pill tone-danger px-2.5 py-0.5 text-2xs">
          <AlertCircle className="size-3" aria-hidden="true" />
          {isMs ? "Kritikal" : "Critical"}
        </span>
      );
    }
    if (norm === "high") {
      return (
        <span className="tone-chip tone-chip-pill tone-warning px-2.5 py-0.5 text-2xs">
          <AlertCircle className="size-3" aria-hidden="true" />
          {isMs ? "Tinggi" : "High Priority"}
        </span>
      );
    }
    return (
      <span className="tone-chip tone-chip-pill tone-success px-2.5 py-0.5 text-2xs">
        <ShieldCheck className="size-3" aria-hidden="true" />
        {isMs ? "Biasa" : "Normal"}
      </span>
    );
  };

  return (
    <div className="w-full space-y-10">
      <div className="flex flex-col items-stretch justify-between gap-4 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-2">
          {categoryTabs.map((tab) => {
            const isActive = selectedCategory === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCategory(tab.value)}
                className={cn(
                  "cursor-pointer rounded-control px-4 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none sm:text-sm",
                  isActive
                    ? "bg-foreground text-background"
                    : "bg-work-panel text-foreground hover:bg-accent-subtle-strong"
                )}
              >
                {isMs ? tab.labelMs : tab.labelEn}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <label htmlFor="needs-search" className="sr-only">
            {isMs ? "Cari barangan keperluan" : "Search wishlist items"}
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="needs-search"
            placeholder={isMs ? "Cari barangan / jenama..." : "Search items / brands..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="py-2 pl-9 text-xs sm:text-sm"
          />
        </div>
      </div>

      {isPending && needs.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground">
          <Loader2
            className="mx-auto mb-3 size-8 animate-spin text-primary-ink motion-reduce:animate-none"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold">
            {isMs ? "Memuatkan senarai keperluan..." : "Loading wishlist needs..."}
          </p>
        </div>
      ) : needs.length === 0 ? (
        <Card className="text-center">
          <CardContent className="space-y-3 py-8">
            <Package className="mx-auto size-10 text-muted-foreground opacity-50" aria-hidden="true" />
            <h3 className="font-heading text-lg font-bold text-foreground">
              {isMs ? "Tiada barangan dijumpai" : "No wishlist items found"}
            </h3>
            <p className="text-sm text-muted-foreground">
              {isMs
                ? "Cuba tukar kategori atau kata carian anda."
                : "Try switching categories or clearing your search term."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {needs.map((item) => (
            <Card key={item.id} className="justify-between">
              <CardHeader className="gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="eyebrow rounded-sm bg-muted px-2.5 py-1">
                    {getRehabNeedCategoryLabel(item.category, isMs)}
                  </span>
                  {getUrgencyBadge(item.urgencyLevel)}
                </div>

                <div>
                  <CardTitle as="h3" className="text-lg leading-snug">
                    {isMs ? item.nameMs : item.name}
                  </CardTitle>
                  {isMs && (
                    <p className="mt-0.5 text-xs font-medium italic text-muted-foreground">
                      {item.name}
                    </p>
                  )}
                </div>

                <CardDescription>
                  {isMs ? item.descriptionMs : item.description}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">
                      {isMs ? "Kuantiti Diperlukan:" : "Quantity Needed:"}
                    </span>
                    <span className="rounded-sm bg-muted/60 px-2 py-0.5 font-medium text-foreground/90">
                      {item.quantityNeeded}
                    </span>
                  </div>

                  {item.brand && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-foreground">
                        {isMs ? "Cadangan Jenama:" : "Brand / Spec:"}
                      </span>
                      <span className="font-medium text-muted-foreground">{item.brand}</span>
                    </div>
                  )}

                  {item.estimatedCostMYR && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-foreground">
                        {isMs ? "Anggaran Kos:" : "Estimated Cost:"}
                      </span>
                      <span className="font-mono font-bold text-success-text">
                        RM {item.estimatedCostMYR.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 border-t border-border pt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopySpec(item)}
                    className="w-full cursor-pointer gap-1.5"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="size-3.5 text-success-text" aria-hidden="true" />
                        {isMs ? "Disalin!" : "Copied Spec!"}
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        {isMs ? "Salin Spesifikasi" : "Copy Item Spec"}
                      </>
                    )}
                  </Button>

                  {item.shopeeLink && (
                    <a
                      href={item.shopeeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={
                        isMs ? `Cari ${item.nameMs} di Shopee` : `Search ${item.name} on Shopee`
                      }
                      className={buttonVariants({ variant: "outline", size: "icon-sm" })}
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="mt-12">
        <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-primary-ink">
              {isMs
                ? "Panduan Penghantaran & Bantuan Barangan"
                : "Physical Delivery & In-Kind Donation Guide"}
            </p>
            <CardTitle as="h3" className="text-xl sm:text-2xl">
              {isMs
                ? "Lokasi Drop-Off & Alamat Kurier Santuari"
                : "Drop-off Location & Sanctuary Courier Address"}
            </CardTitle>
          </div>
          <a
            href={`${SHELTER_WHATSAPP_URL}?text=Hi%20Hope%20for%20Strays%2C%20I%20would%20like%20to%20arrange%20a%20wishlist%20item%20drop-off.`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "contrast", size: "sm", className: "gap-2" })}
          >
            <HeartHandshake className="size-4" aria-hidden="true" />
            {isMs ? "WhatsApp Meja Santuari" : "WhatsApp Shelter Desk"}
          </a>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 gap-6 border-t border-border pt-5 md:grid-cols-2">
            <div className="flex items-start gap-3.5">
              <IconTile size="sm">
                <MapPin aria-hidden="true" />
              </IconTile>
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-bold text-foreground">
                  {isMs
                    ? "Pusat Santuari & Rumah Pemulihan PJ:"
                    : "Sanctuary & Rehabilitation House:"}
                </p>
                <p className="leading-relaxed text-muted-foreground">
                  No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor, Malaysia
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <IconTile size="sm">
                <Clock aria-hidden="true" />
              </IconTile>
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-bold text-foreground">
                  {isMs ? "Waktu Penerimaan Barangan:" : "Receiving Hours:"}
                </p>
                <p className="leading-relaxed text-muted-foreground">
                  {isMs
                    ? "Selasa hingga Ahad: 10:00 pagi hingga 5:00 petang (Isnin tutup untuk sanitasi mendalam)"
                    : "Tuesday through Sunday: 10:00 AM to 5:00 PM (Closed Mondays for clinical deep clean)"}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
