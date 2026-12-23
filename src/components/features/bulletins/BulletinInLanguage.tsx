"use client";

import Image from "next/image";

import { useLanguage } from "@/components/providers/LanguageProvider";

/**
 * The parts of a notice that change with the reader's language.
 *
 * `BulletinFeed` is a Server Component and the language is client state, so both
 * versions arrive as props and the choice is made here. Neither is ever blank:
 * `toBulletin` puts the English where there is no Malay.
 */
interface InBothLanguages {
  en: string;
  ms: string;
}

export function BulletinText({ en, ms }: InBothLanguages) {
  const { isMs } = useLanguage();
  return <>{isMs ? ms : en}</>;
}

/** The image is described by the notice's title, so its `alt` is translated too. */
export function BulletinImage({ src, sizes, en, ms }: InBothLanguages & { src: string; sizes: string }) {
  const { isMs } = useLanguage();
  return <Image src={src} alt={isMs ? ms : en} fill className="object-cover" sizes={sizes} />;
}

/**
 * `src` must already have passed the host allow-list in `@/lib/domain/bulletinMedia`,
 * which the repository applies to every public notice.
 */
export function BulletinVideo({ src, en, ms }: InBothLanguages & { src: string }) {
  const { isMs } = useLanguage();
  return (
    <iframe
      src={src}
      title={isMs ? ms : en}
      className="h-full w-full border-0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
    ></iframe>
  );
}
