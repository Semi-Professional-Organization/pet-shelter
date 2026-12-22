import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, screen } from "@testing-library/react";

import { Hero } from "@/components/layout/Hero";
import { HomeQuickActionsSection } from "@/components/layout/HomeSections";
import { selectHomeMetrics } from "@/lib/domain/metrics";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: what the home page's impact grid actually renders.
 *
 * The selection logic itself is covered in the node tier
 * (`tests/unit/components/home.test.tsx`); this file exists for the half that
 * only jsdom can catch — a dropped prop, a missing card, an English label on
 * the Malay site, a figure no screen reader is given.
 */

/** One published override, so a test states only the figure it is about. */
function liveMetrics(key: string, metricValue: string) {
  return selectHomeMetrics([
    {
      id: `stat-${key}`,
      key,
      metricValue,
      label: "Live label",
      labelMs: "Label langsung",
      period: "To date",
      periodMs: "Sehingga kini",
      displayOrder: 10,
      isPublished: true,
    },
  ]);
}

function card(key: string): HTMLElement {
  return screen.getByTestId(`impact-stat-${key}`);
}

/**
 * The figure as an assistive technology receives it.
 *
 * Read from the sr-only node rather than the visible digits, which climb after
 * hydration. Asserting on the visible text would make every expectation a race.
 */
function statValue(key: string): string {
  const settled = card(key).querySelector<HTMLElement>("span.sr-only");
  if (!settled) throw new Error(`no screen-reader figure rendered for ${key}`);
  return settled.textContent!.trim();
}

/** What a sighted reader sees right now, mid-climb or settled. */
function visibleValue(key: string): string {
  const shown = card(key).querySelector<HTMLElement>("span[aria-hidden='true']");
  if (!shown) throw new Error(`no visible figure rendered for ${key}`);
  return shown.textContent!.trim();
}

describe("Hero impact metrics", () => {
  it("uses the approved transparent cut-outs in its responsive layouts", () => {
    const { container } = renderWithLanguage(<Hero />);
    const images = Array.from(
      container.querySelectorAll<HTMLImageElement>('img[src^="/cutouts/"]')
    );
    const sources = images.map((image) => image.getAttribute("src"));

    expect(sources).toHaveLength(16);
    expect(images.every((image) => image.getAttribute("alt") === "")).toBe(true);
    expect(images.every((image) => image.closest('[aria-hidden="true"]'))).toBe(true);

    for (const asset of [
      "/cutouts/cat-png-17.png",
      "/cutouts/cat-png-6.png",
      "/cutouts/dog-png-30.png",
      "/cutouts/dog-png-18.png",
      "/cutouts/cat-png-28.png",
      "/cutouts/dog-png-22.png",
      "/cutouts/dog-png-14.png",
      "/cutouts/cat-png-20.png",
    ]) {
      expect(sources.filter((source) => source === asset)).toHaveLength(2);
    }
  });

  it("renders all five counters with the curated figures when given no metrics", () => {
    renderWithLanguage(<Hero />);

    expect(screen.getAllByTestId(/^impact-stat-/)).toHaveLength(5);
    expect(statValue("home_animals_neutered")).toBe("520+");
    expect(statValue("home_animals_rehabilitated")).toBe("380+");
    expect(statValue("home_animals_adopted")).toBe("290+");
    expect(statValue("home_active_volunteers")).toBe("150+");
    expect(statValue("home_collaborations")).toBe("25+");
    expect(screen.getByText("Neutered via TNRM")).toBeInTheDocument();
  });

  it("renders the live figure when the server supplies one", () => {
    renderWithLanguage(
      <Hero metrics={liveMetrics("home_animals_neutered", "640+")} />
    );

    expect(statValue("home_animals_neutered")).toBe("640+");
    // Unoverridden slots still show their curated figure rather than disappearing.
    expect(statValue("home_animals_rehabilitated")).toBe("380+");
    expect(statValue("home_animals_neutered")).not.toBe("520+");
  });

  it("falls back to the curated grid when handed an empty array", () => {
    renderWithLanguage(<Hero metrics={[]} />);

    expect(statValue("home_animals_neutered")).toBe("520+");
    expect(screen.getAllByTestId(/^impact-stat-/)).toHaveLength(5);
  });

  describe("count-up", () => {
    // Hero's first state is the settled figure and the climb starts on the first
    // animation frame, so a `waitFor` on the settled value passes at t=0 without
    // seeing a frame. These drive the frames on a fake clock instead. Only the
    // clocks the count-up reads are faked: requestAnimationFrame, and the
    // performance.now() its timestamps are measured against.
    beforeEach(() => {
      vi.useFakeTimers({
        toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Runs one animation frame and commits what it rendered. */
    function nextFrame() {
      act(() => {
        vi.advanceTimersToNextFrame();
      });
    }

    /** Runs every remaining frame, so the climb has ended however long it takes. */
    function finishClimb() {
      act(() => {
        vi.runAllTimers();
      });
    }

    it("keeps a non-numeric figure verbatim rather than animating it to nothing", () => {
      // `ImpactStat.metricValue` is free-form. The count-up must leave anything
      // without digits alone instead of rendering an empty or NaN counter. The
      // other four cards climb on these same frames, so it had frames to move on.
      renderWithLanguage(<Hero metrics={liveMetrics("home_collaborations", "Ongoing")} />);

      expect(statValue("home_collaborations")).toBe("Ongoing");
      nextFrame();
      expect(visibleValue("home_collaborations")).toBe("Ongoing");
      finishClimb();
      expect(visibleValue("home_collaborations")).toBe("Ongoing");
    });

    it("preserves a percentage suffix while the digits climb", () => {
      renderWithLanguage(<Hero metrics={liveMetrics("home_animals_adopted", "100%")} />);

      expect(statValue("home_animals_adopted")).toBe("100%");
      nextFrame();
      const midClimb = visibleValue("home_animals_adopted");
      expect(midClimb).toMatch(/^\d+%$/);
      expect(Number.parseInt(midClimb, 10)).toBeLessThan(100);

      finishClimb();
      expect(visibleValue("home_animals_adopted")).toBe("100%");
    });

    it("settles a grouped figure back on the published string", () => {
      // Which intermediate frames are legal is settled deterministically in the
      // node tier against `splitFigure`/`formatFigureFrame`. What this tier owns
      // is that the climb really runs, then ends on the real figure, not near it.
      renderWithLanguage(<Hero metrics={liveMetrics("home_animals_neutered", "1,250")} />);

      expect(statValue("home_animals_neutered")).toBe("1,250");
      nextFrame();
      const midClimb = Number(visibleValue("home_animals_neutered").split(",").join(""));
      expect(midClimb).toBeGreaterThanOrEqual(0);
      expect(midClimb).toBeLessThan(1250);

      finishClimb();
      expect(visibleValue("home_animals_neutered")).toBe("1,250");
    });
  });

  it("renders Malay labels on the Malay site", () => {
    renderWithLanguage(<Hero />, { language: "ms" });

    expect(screen.getByText("Dimandulkan (TNRM)")).toBeInTheDocument();
    expect(screen.getByText("Sukarelawan Aktif")).toBeInTheDocument();
    expect(screen.queryByText("Neutered via TNRM")).not.toBeInTheDocument();
  });
});

describe("Hero impact metrics — accessibility", () => {
  it("gives assistive tech the settled figure and hides the climbing digits", () => {
    // Regression: the figure previously carried an `aria-label` on a bare span.
    // A span maps to role=generic, which prohibits naming, so the label was
    // dropped and the only other copy was aria-hidden — announcing no number.
    renderWithLanguage(<Hero />);

    for (const key of [
      "home_animals_neutered",
      "home_animals_rehabilitated",
      "home_animals_adopted",
      "home_active_volunteers",
      "home_collaborations",
    ]) {
      const settled = card(key).querySelector("span.sr-only");
      expect(settled).not.toBeNull();
      expect(settled!.textContent!.trim().length).toBeGreaterThan(0);
      expect(settled!.getAttribute("aria-hidden")).toBeNull();
      expect(card(key).querySelector("span[aria-hidden='true']")).not.toBeNull();
    }
  });
});

describe("Hero action triggers", () => {
  // One call to action since the cut-out redesign. This used to pin three hero links as "the
  // three destinations the sitemap requires", but no such sitemap was ever written down —
  // `tasks/decisions/2026-09-22-hero-drops-the-unopenable-quiz-and-sponsor-dialogs.md` traced
  // it. What that test did protect is that Donate and Get Involved stay reachable from `/`;
  // the quick actions below carry them now, so that is what the last case pins.
  it("routes its call to action to the animals page", () => {
    renderWithLanguage(<Hero />);

    expect(screen.getByRole("link", { name: /Meet Our Animals/i })).toHaveAttribute(
      "href",
      "/pets"
    );
  });

  it("labels the call to action in Malay on the Malay site", () => {
    renderWithLanguage(<Hero />, { language: "ms" });

    expect(screen.getByRole("link", { name: /Lihat Haiwan Reskue/i })).toHaveAttribute(
      "href",
      "/pets"
    );
    expect(screen.queryByRole("link", { name: /Meet Our Animals/i })).not.toBeInTheDocument();
  });

  it("keeps Donate and Get Involved one section below the hero", () => {
    renderWithLanguage(<HomeQuickActionsSection />);

    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));

    expect(hrefs).toContain("/donate");
    expect(hrefs).toContain("/get-involved");
  });

  // The Sponsor card follows the flag (src/lib/sponsorshipFlag.ts); its prop defaults to off.
  it.each(["en", "ms"] as const)("shows the Sponsor card only while sponsorship is on (%s)", (language) => {
    const { unmount } = renderWithLanguage(<HomeQuickActionsSection sponsorshipEnabled />, { language });
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(document.body.textContent ?? "").toMatch(/sponsor|taja/i);
    unmount();

    renderWithLanguage(<HomeQuickActionsSection />, { language });
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(document.body.textContent ?? "").not.toMatch(/sponsor|taja|penaja/i);
  });
});
