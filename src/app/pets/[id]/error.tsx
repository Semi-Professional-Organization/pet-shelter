"use client";

import { useEffect } from "react";
import { DatabaseZap } from "lucide-react";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";

/**
 * Shown when a profile cannot be rendered, which is a database outage on a page that was not saved
 * before it. The error's text is never shown: a database error can quote a row.
 */
export default function PetProfileError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useLanguage();

  useEffect(() => {
    console.error("[pets] A profile could not be shown:", error.digest ?? error.name);
  }, [error]);

  return (
    <div className="px-6 py-16 sm:px-8 sm:py-20">
      <title>{`${t("petDetail.unavailableTitle")} | Hope for Strays`}</title>
      <Card role="alert" className="mx-auto max-w-lg items-center gap-4 px-6 text-center sm:px-8">
        <IconTile variant="subtle" size="lg">
          <DatabaseZap aria-hidden="true" />
        </IconTile>

        <div className="max-w-md space-y-1.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            {t("petDetail.unavailableTitle")}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{t("petDetail.unavailableDesc")}</p>
        </div>

        <Button type="button" variant="outline" onClick={retry}>
          {t("petDetail.unavailableRetry")}
        </Button>
      </Card>
    </div>
  );
}
