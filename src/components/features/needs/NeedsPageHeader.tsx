"use client";

import { PageHeader } from "@/components/layout/Section";
import { useLanguage } from "@/components/providers/LanguageProvider";

export function NeedsPageHeader() {
  const { isMs } = useLanguage();

  return (
    <PageHeader
      title={isMs ? "Keperluan Rumah Pemulihan" : "Rehabilitation House Needs"}
      subtitle={
        isMs
          ? "Santuari dan Rumah Pemulihan kami menjaga lebih 40 anjing dan kucing yang sedang pulih selepas pembedahan, rawatan trauma, dan terapi kurap. Sokong pemulihan mereka dengan menyumbang nutrisi klinikal, bekalan luka steril, dan peralatan TNRM berperikemanusiaan."
          : "Our Sanctuary & Rehabilitation House cares for 40+ recovering dogs and cats post-surgery, trauma treatment, and mange therapy. Support their direct recovery by donating essential clinical nutrition, sterile wound supplies, and humane TNRM equipment."
      }
    />
  );
}
