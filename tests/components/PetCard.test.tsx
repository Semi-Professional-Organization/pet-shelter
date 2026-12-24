import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import type { Pet } from "@/types/pet";
import { PetCard } from "@/components/features/pets/PetCard";
import { makePet, renderWithLanguage } from "./support/render";

/**
 * Tier 4 (jsdom). `PetCard` is rendered by the public catalogue and the home page's featured
 * strip, so a throw here does not break one card — it takes down the whole grid.
 */

function renderCard(overrides: Partial<Pet>) {
  return renderWithLanguage(<PetCard pet={makePet(overrides)} onSelectPet={vi.fn()} />);
}

describe("PetCard", () => {
  describe("the sex label", () => {
    it("labels the two recorded sexes", () => {
      renderCard({ gender: "Male", age: "2 years" });
      // The pill carries the sex alone; the age sits beside the name, where the weight was.
      expect(screen.getByText("Male")).toBeTruthy();
      expect(screen.getByText("2 years")).toBeTruthy();
    });

    it.each(["male", "Unknown", ""])(
      "renders instead of throwing when the stored value is %j",
      (stored) => {
        // `gender` is a free-text column, only cast by the mapper, so the type promises more than
        // the data does. An earlier version looked the label key up in a `Record<Gender, string>`:
        // any other value produced an `undefined` key, `t()` called `.split` on it, and the render
        // threw — one mistyped row crashing every card on the page.
        //
        // What is asserted is that the card renders a label, not which one: a stored "male" shows
        // as Female today, which is wrong for that row and kept only so this card agrees with the
        // dialog, detail page and carousel. Pinning the wording would make that a requirement.
        renderCard({ gender: stored as Pet["gender"], age: "1 year" });

        expect(screen.getByText(/^(Male|Female)$/)).toBeTruthy();
      }
    );
  });

  describe("the photo", () => {
    const pet = makePet({ name: "Aaa", image: "https://example.test/old.jpg" });
    const card = (image: string) => <PetCard pet={{ ...pet, image }} onSelectPet={vi.fn()} />;
    const photo = () => screen.getByAltText(/Aaa/);

    it("follows the pet when its photo changes on a mounted card", () => {
      const { rerender } = renderWithLanguage(card("https://example.test/old.jpg"));
      rerender(card("https://example.test/new.jpg"));

      expect(photo()).toHaveAttribute("src", "https://example.test/new.jpg");
    });

    it("falls back for a photo that failed, and not for the one that replaces it", () => {
      const { rerender } = renderWithLanguage(card("https://example.test/broken.jpg"));
      fireEvent.error(photo());
      expect(photo().getAttribute("src")).toContain("images.unsplash.com");

      rerender(card("https://example.test/broken.jpg"));
      expect(photo().getAttribute("src")).toContain("images.unsplash.com");

      rerender(card("https://example.test/new.jpg"));
      expect(photo()).toHaveAttribute("src", "https://example.test/new.jpg");
    });

    it("falls back when the pet has no photo", () => {
      renderWithLanguage(card(""));
      expect(photo().getAttribute("src")).toContain("images.unsplash.com");
    });
  });

  describe("training tags", () => {
    it.each([
      ["House-Trained", "lucide-house-check"],
      ["House Trained", "lucide-house-check"],
      ["Litter Trained", "lucide-litter-box"],
      ["leash_trained", "lucide-footprints"],
    ])("draws %j with the Training row's icon, not a text chip", (tag, iconClass) => {
      // The card's own TAG_ICONS matched only one exact spelling per tag and used other icons,
      // so a card and the quick view it opens disagreed on the same pet.
      const { container } = renderCard({ tags: [tag] });

      expect(container.querySelector(`svg.${iconClass}`)).not.toBeNull();
      expect(container.querySelector("li.bg-secondary")).toBeNull();
    });

    it("names a training icon as the Training row does, not by the raw tag", () => {
      renderCard({ tags: ["leash_trained"] });

      expect(screen.getByText("Leash Trained")).toBeTruthy();
      expect(screen.queryByText("leash_trained")).toBeNull();
    });

    it("keeps other known tags on their own icons, and unknown ones as chips", () => {
      // "constructor" names an Object.prototype property, which a plain lookup would render.
      const { container } = renderCard({ tags: ["Playful", "constructor"] });

      expect(container.querySelector("svg.lucide-volleyball")).not.toBeNull();
      expect(screen.getByText("constructor").closest("li")?.querySelector("svg")).toBeNull();
    });
  });

  describe("other tags", () => {
    it.each([
      ["needs-socialising", "lucide-sprout"],
      ["Needs Socializing", "lucide-sprout"],
      ["under_veterinary_care", "lucide-stethoscope"],
      ["Good\u2013with\u2013Dogs", "lucide-dog"],
      ["Playful\u200B", "lucide-volleyball"],
    ])("draws %j with its icon, not a text chip", (tag, iconClass) => {
      const { container } = renderCard({ tags: [tag] });

      expect(container.querySelector(`svg.${iconClass}`)).not.toBeNull();
      expect(container.querySelector("li.bg-secondary")).toBeNull();
    });

    it("takes the training out of a combined tag, and keeps a half-known rest whole", () => {
      const { container } = renderCard({ tags: ["House-Trained, playful; Loves Belly Rubs"] });

      expect(container.querySelector("svg.lucide-house-check")).not.toBeNull();
      const chips = [...container.querySelectorAll("li.bg-secondary")].map((chip) => chip.textContent);
      expect(chips).toEqual(["playful, Loves Belly Rubs"]);
    });

    // Split, "No cats, dogs or kids" would read as a card that welcomes dogs and kids.
    it.each(["Loves Belly Rubs, snores", "No cats, dogs or kids", "Good with dogs, cats"])(
      "shows the combined tag %j exactly as typed, because part of it is unknown",
      (tag) => {
        const { container } = renderCard({ tags: [tag] });
        expect(screen.getByText(tag)).toBeInTheDocument();
        expect(container.querySelectorAll("li")).toHaveLength(1);
      }
    );

    it("does not split a list with a 'no' in front because the tag also names training", () => {
      const { container } = renderCard({ tags: ["No cats, dogs or kids, house trained"] });
      expect(container.querySelector("svg.lucide-house-check")).not.toBeNull();
      expect(container.querySelector("svg.lucide-ban")).toBeNull();
      expect(screen.getByText("No cats, dogs or kids")).toBeInTheDocument();
    });

    it("splits a combined tag without training when every part is known", () => {
      const { container } = renderCard({ tags: ["Playful, sponsor-needed"] });
      expect(container.querySelector("svg.lucide-volleyball")).not.toBeNull();
      expect(container.querySelector("svg.lucide-heart-handshake")).not.toBeNull();
    });

    it.each([
      [["House-Trained, Leash Trained", "leash_trained"], "lucide-footprints"],
      [["Litter Trained", "Litter Box Trained"], "lucide-litter-box"],
      [["Playful, Gentle", "playful"], "lucide-volleyball"],
    ])("draws the tags %j with one icon for each meaning", (tags, iconClass) => {
      const { container } = renderCard({ tags });
      expect(container.querySelectorAll(`svg.${iconClass}`)).toHaveLength(1);
    });

    it("skips a NULL or non-string tag instead of throwing", () => {
      const { container } = renderCard({ tags: [null, 7, "Playful"] as unknown as string[] });
      expect(container.querySelector("svg.lucide-volleyball")?.closest("ul")?.children).toHaveLength(1);
    });
  });
});

// The card's primary action follows getPlacementOptions: adopt for an available animal, foster
// for one tagged "Needs Socialising", sponsorship for one in rehabilitation.
function renderCardWithActions(overrides: Partial<Pet>, sponsorshipEnabled = true) {
  renderWithLanguage(
    <PetCard
      pet={makePet(overrides)}
      onSelectPet={vi.fn()}
      onAdoptPet={vi.fn()}
      onSponsorPet={vi.fn()}
      sponsorshipEnabled={sponsorshipEnabled}
    />
  );
}

describe("PetCard primary action", () => {
  it("offers adoption for an available animal", () => {
    renderCardWithActions({ name: "Bolt", status: "Available", tags: ["Playful"] });
    expect(screen.getByRole("button", { name: /adopt/i })).toBeEnabled();
    expect(screen.queryByRole("link", { name: /apply to foster/i })).not.toBeInTheDocument();
  });

  it("offers Apply to Foster, naming the animal, for one that needs socialising", () => {
    renderCardWithActions({ name: "Bolt", status: "Available", tags: ["Needs Socialising"] });
    const foster = screen.getByRole("link", { name: /apply to foster/i });
    expect(foster.getAttribute("href")).toContain(encodeURIComponent("foster Bolt"));
    expect(screen.queryByRole("button", { name: /^adopt$/i })).not.toBeInTheDocument();
  });

  it("offers sponsorship, not foster, for an animal in rehabilitation", () => {
    renderCardWithActions({ name: "Bolt", status: "In Rehabilitation", tags: ["Needs Socialising"] });
    expect(screen.getByRole("button", { name: /sponsor me/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /apply to foster/i })).not.toBeInTheDocument();
  });

  // Sponsorship off (src/lib/sponsorshipFlag.ts): Details is the only action, as for alumni.
  it("offers nothing but Details for an animal in rehabilitation while sponsorship is off", () => {
    renderCardWithActions(
      { name: "Bolt", status: "In Rehabilitation", tags: ["Needs Socialising"] },
      false
    );
    expect(screen.queryByRole("button", { name: /sponsor/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /apply to foster/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /details/i })).toBeInTheDocument();
  });

  it("drops the sponsor-needed tag only while sponsorship is off", () => {
    renderCardWithActions({ name: "Bolt", status: "In Rehabilitation", tags: ["Sponsor Needed"] }, false);
    expect(screen.queryByText(/sponsor needed/i)).not.toBeInTheDocument();
  });

  it("keeps the sponsor-needed tag while sponsorship is on", () => {
    renderCardWithActions({ name: "Bolt", status: "In Rehabilitation", tags: ["Sponsor Needed"] });
    expect(screen.getAllByText("Sponsor Needed").length).toBeGreaterThan(0);
  });
});
