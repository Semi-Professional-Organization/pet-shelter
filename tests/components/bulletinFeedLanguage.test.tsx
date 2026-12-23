import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

import { BulletinFeed } from "@/components/features/bulletins/BulletinFeed";
import type { Bulletin } from "@/types/bulletin";
import { renderWithLanguage } from "./support/render";

/**
 * The notices themselves follow the reader's language, in every layout.
 *
 * Each case asserts the other language is ABSENT: a feed that printed both
 * would pass a check for presence alone.
 */

const EN = { title: "Clinic moves to Sunday", content: "Bring your cat in a carrier." };
const MS = { title: "Klinik dipindahkan ke Ahad", content: "Bawa kucing anda dalam sangkar." };

/** As `getPublicBulletins` hands one over: the Malay fields are never blank. */
function notice(over: Partial<Bulletin> = {}): Bulletin {
  return {
    id: "notice",
    title: EN.title,
    titleMs: MS.title,
    content: EN.content,
    contentMs: MS.content,
    category: "announcement",
    targetPage: "all",
    mediaType: "none",
    isPinned: false,
    publishedAt: "2026-09-01",
    authorName: "Shelter Team",
    ...over,
  };
}

// Embla, behind the carousel, observes its slides and jsdom has no IntersectionObserver.
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

const layouts = ["grid", "carousel", "lead"] as const;

describe.each(layouts)("BulletinFeed notices in the %s layout", (layout) => {
  function renderFeed(bulletin: Bulletin, language: "en" | "ms") {
    return renderWithLanguage(
      <BulletinFeed bulletins={[bulletin]} titleKey="home.bulletinsTitle" layout={layout} />,
      { language },
    );
  }

  it("shows the Malay title and body on the Malay site", () => {
    renderFeed(notice(), "ms");

    expect(screen.getByRole("heading", { name: MS.title })).toBeInTheDocument();
    expect(screen.getByText(MS.content)).toBeInTheDocument();
    expect(screen.queryByText(EN.title)).not.toBeInTheDocument();
    expect(screen.queryByText(EN.content)).not.toBeInTheDocument();
  });

  it("shows the English title and body on the English site", () => {
    renderFeed(notice(), "en");

    expect(screen.getByRole("heading", { name: EN.title })).toBeInTheDocument();
    expect(screen.getByText(EN.content)).toBeInTheDocument();
    expect(screen.queryByText(MS.title)).not.toBeInTheDocument();
    expect(screen.queryByText(MS.content)).not.toBeInTheDocument();
  });

  it.each(["en", "ms"] as const)("shows an untranslated notice in English on the %s site", (language) => {
    renderFeed(notice({ titleMs: EN.title, contentMs: EN.content }), language);

    expect(screen.getByRole("heading", { name: EN.title })).toBeInTheDocument();
    expect(screen.getByText(EN.content)).toBeInTheDocument();
  });

  it.each([
    ["en", EN.title],
    ["ms", MS.title],
  ] as const)("describes the notice's image in the reader's language on the %s site", (language, title) => {
    renderFeed(
      notice({ mediaType: "image", mediaUrl: "https://images.unsplash.com/photo-1" }),
      language,
    );

    expect(screen.getByRole("img")).toHaveAttribute("alt", title);
  });

  it.each([
    ["en", EN.title],
    ["ms", MS.title],
  ] as const)("names the notice's video in the reader's language on the %s site", (language, title) => {
    const { container } = renderFeed(
      notice({ mediaType: "video", videoEmbedUrl: "https://www.youtube-nocookie.com/embed/abc" }),
      language,
    );

    expect(container.querySelector("iframe")).toHaveAttribute("title", title);
  });
});

describe("BulletinFeed's thumbnail rail in the lead layout", () => {
  it.each([
    ["en", "Second notice", "Notis kedua"],
    ["ms", "Notis kedua", "Second notice"],
  ] as const)("shows the smaller notices in the reader's language on the %s site", (language, shown, hidden) => {
    renderWithLanguage(
      <BulletinFeed
        bulletins={[
          notice(),
          notice({
            id: "second",
            title: "Second notice",
            titleMs: "Notis kedua",
            mediaType: "image",
            mediaUrl: "https://images.unsplash.com/photo-2",
          }),
        ]}
        titleKey="home.bulletinsTitle"
        layout="lead"
      />,
      { language },
    );

    expect(screen.getByRole("heading", { name: shown })).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("alt", shown);
    expect(screen.queryByText(hidden)).not.toBeInTheDocument();
  });
});
