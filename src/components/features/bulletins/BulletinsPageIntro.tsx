"use client";

import { PageHeader } from "@/components/layout/Section";
import { useTypedTranslation } from "@/components/providers/LanguageProvider";

export function BulletinsPageIntro() {
  const { t } = useTypedTranslation();

  return <PageHeader title={t("bulletins.title")} subtitle={t("bulletins.subtitle")} />;
}
