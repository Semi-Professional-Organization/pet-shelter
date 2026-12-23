import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";

import { PetDetailDialog } from "@/components/features/pets/PetDetailDialog";
import { renderWithLanguage, makePet } from "./support/render";

describe("PetDetailDialog training row", () => {
  it("shows the gallery quick view's training once, as the row and not as chips", () => {
    renderWithLanguage(
      <PetDetailDialog
        pet={makePet({ id: "pet-dialog-under-test", tags: ["Litter Box Trained", "Playful"] })}
        open
        onOpenChange={vi.fn()}
        onStartAdoption={vi.fn()}
      />
    );

    const list = screen.getByRole("list", { name: /^training$/i });
    expect(within(list).getByText("Litter Box Trained")).toBeInTheDocument();
    expect(list.querySelector("svg")).toHaveClass("lucide-litter-box");
    expect(screen.getAllByText("Litter Box Trained")).toHaveLength(1);
    expect(screen.getByText("Playful")).toBeInTheDocument();
  });
});

describe("PetDetailDialog photo (#244)", () => {
  const props = { open: true, onOpenChange: vi.fn(), onStartAdoption: vi.fn() };
  const a = makePet({ id: "a", name: "Aaa", image: "https://example.test/a.jpg" });
  const b = makePet({ id: "b", name: "Bbb", image: "https://example.test/b.jpg" });
  const photoOf = (name: RegExp) => screen.getByAltText(name).getAttribute("src");

  it("shows each pet's own photo after mounting with no pet, as the gallery does", () => {
    const { rerender } = renderWithLanguage(<PetDetailDialog pet={null} {...props} />);

    rerender(<PetDetailDialog pet={a} {...props} />);
    expect(photoOf(/Aaa/)).toBe(a.image);

    rerender(<PetDetailDialog pet={b} {...props} />);
    expect(photoOf(/Bbb/)).toBe(b.image);
  });

  it("falls back for the pet whose photo fails, and not for the next one", () => {
    const { rerender } = renderWithLanguage(<PetDetailDialog pet={null} {...props} />);
    rerender(<PetDetailDialog pet={a} {...props} />);

    fireEvent.error(screen.getByAltText(/Aaa/));
    expect(photoOf(/Aaa/)).toContain("images.unsplash.com");

    rerender(<PetDetailDialog pet={b} {...props} />);
    expect(photoOf(/Bbb/)).toBe(b.image);
  });
});
