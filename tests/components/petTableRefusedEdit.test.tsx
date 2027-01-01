import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import type { Pet } from "@/types/pet";
import { makePet, renderWithLanguage, setupUser } from "./support/render";

/**
 * #335 on the admin table and its form together: an edit refused because another admin saved the
 * animal first keeps the form, the typed text and the reason on screen, and the form opened next
 * shows the other admin's text. The Server Actions are doubled.
 */
vi.mock("@/actions/pets", () => ({
  createPet: vi.fn(),
  updatePet: vi.fn(),
  toggleArchivePet: vi.fn(),
  updatePetStatus: vi.fn(),
}));

import { updatePet, updatePetStatus, type PetWriteResult } from "@/actions/pets";
import { PetDataTable } from "@/components/admin/PetDataTable";

const CHANGED = "This animal was changed after you opened this form. Nothing was saved.";
const opened: Pet = makePet({
  id: "db-row",
  name: "Milo",
  description: "The text both admins opened.",
  rescueStory: "A rescue story long enough to save.",
  birthDate: "2024-06-12",
  intakeDate: "2026-04-01",
  updatedAt: "2026-12-01T08:00:00.000Z",
});
const savedByB: Pet = { ...opened, description: "Typed by the other admin.", updatedAt: "2026-12-01T09:00:00.000Z" };

const editButton = () => screen.getByRole("button", { name: /^edit$/i });
const dialog = () => screen.getByRole("dialog");
const saveButton = () => within(dialog()).getByRole("button", { name: /update pet profile/i });
/** The fields and buttons, which the browser refuses to type in, click or drop on while `inert`. */
const form = () => dialog().querySelector("form")!;
const description = () => within(dialog()).getByLabelText(/short card summary/i);

beforeEach(() => {
  vi.mocked(updatePet).mockReset();
  vi.mocked(updatePetStatus).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("an edit refused because another admin saved first", () => {
  it("keeps the form open with its text and the reason, then reopens on the stored animal", async () => {
    vi.mocked(updatePet).mockResolvedValue({ success: false, error: CHANGED, current: savedByB });
    renderWithLanguage(<PetDataTable initialPets={[opened]} canEmailSponsors={false} />);
    const user = setupUser();

    await user.click(editButton());
    await user.clear(description());
    await user.type(description(), "Typed by this admin.");
    await user.click(saveButton());

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(CHANGED);
    expect(description()).toHaveValue("Typed by this admin.");
    expect(form()).not.toHaveAttribute("inert");

    await user.click(within(dialog()).getByRole("button", { name: /cancel/i }));
    await user.click(editButton());

    expect(description()).toHaveValue("Typed by the other admin.");
    expect(within(dialog()).queryByRole("alert")).toBeNull();
  });

  // What is typed after Save was never sent, and closes with the form.
  it("locks the form while it saves, and closes it once the edit is stored", async () => {
    let answer!: (value: PetWriteResult) => void;
    vi.mocked(updatePet).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderWithLanguage(<PetDataTable initialPets={[opened]} canEmailSponsors={false} />);
    const user = setupUser();

    await user.click(editButton());
    expect(form()).not.toHaveAttribute("inert");
    await user.click(saveButton());
    await waitFor(() => expect(updatePet).toHaveBeenCalledTimes(1));
    expect(form()).toHaveAttribute("inert");

    await act(async () => answer({ success: true, data: savedByB }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

it("disables a row's Edit while its own write is in flight, and only that row's", async () => {
  let answer!: (value: PetWriteResult) => void;
  vi.mocked(updatePetStatus).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  renderWithLanguage(
    <PetDataTable initialPets={[opened, makePet({ id: "other", name: "Luna" })]} canEmailSponsors={false} />
  );
  const user = setupUser();
  const editOf = (name: string) =>
    within(screen.getByRole("row", { name: new RegExp(name) })).getByRole("button", { name: /^edit$/i });

  await user.selectOptions(screen.getByLabelText(/change status for milo/i), "Pending");

  expect(editOf("Milo")).toBeDisabled();
  expect(editOf("Luna")).toBeEnabled();

  await act(async () => answer({ success: true, data: { ...savedByB, status: "Pending" } }));

  expect(editOf("Milo")).toBeEnabled();
});
